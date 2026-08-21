"""BioScan Intelligence API — FastAPI backend with 6-agent Agentic AI Orchestration."""

from __future__ import annotations

import base64
import json
import logging
import queue
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Generator

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .services.orchestration import ClinicalOrchestrator
from .services.orchestration import MODEL_DEEP, MODEL_FAST, MODEL_VISION
from .services.blood import prepare_blood_values

import os
import certifi

# Fix potential SSL certificate bundle issues in virtual environments/IDE runtimes
for env_var in ["REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE", "SSL_CERT_FILE"]:
    if env_var in os.environ:
        val = os.environ[env_var]
        if not val or not os.path.exists(val):
            os.environ[env_var] = certifi.where()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------
app = FastAPI(
    title="BioScan Intelligence API",
    version="0.3.0",
    description="Doctor-assistive medical analysis powered by 6-agent Agentic AI.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5173", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

orchestrator = ClinicalOrchestrator()
reports: dict[str, dict[str, Any]] = {}


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class PatientContext(BaseModel):
    patientName: str = Field(default="Demo Patient", max_length=80)
    patientId: str = Field(default="DEMO-001", max_length=40)
    age: str = Field(default="", max_length=12)
    sex: str = Field(default="", max_length=24)
    clinician: str = Field(default="", max_length=80)
    notes: str = Field(default="", max_length=400)


class BloodAnalysisRequest(BaseModel):
    context: PatientContext
    values: dict[str, float | None]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def save_report(
    module: str,
    context: dict[str, Any],
    analysis: dict[str, Any],
) -> dict[str, Any]:
    report_id = str(uuid.uuid4())
    report = {
        "id": report_id,
        "module": module,
        "createdAt": now_iso(),
        "context": context,
        "analysis": analysis,
        "doctorReview": {
            "status": "Pending doctor review",
            "decision": "",
            "reviewedBy": "",
        },
        "disclaimer": (
            "AI output is assistive only. A licensed doctor or specialist must "
            "confirm findings, diagnosis, and treatment decisions."
        ),
    }
    reports[report_id] = report
    return report


def patient_context_evidence(context: dict[str, Any]) -> list[str]:
    evidence: list[str] = []
    if context.get("age") or context.get("sex"):
        age = context.get("age") or "not specified"
        sex = context.get("sex") or "not specified"
        evidence.append(f"Patient demographics: age {age}, sex {sex}.")
    if context.get("notes"):
        evidence.append(f"Clinical notes from requester: {context['notes']}.")
    return evidence


async def read_image_upload(image: UploadFile) -> tuple[bytes, str]:
    if not image.content_type or not image.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a valid image file (PNG, JPG, WebP).",
        )
    content = await image.read()
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image must be smaller than 8 MB.")
    return content, image.content_type


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _stream_pipeline(
    module: str,
    context: dict,
    evidence: list,
    image_bytes: bytes | None = None,
    image_mime: str = "image/jpeg",
) -> Generator[str, None, None]:
    """Run the pipeline in a thread and yield SSE events as agents fire."""
    q: "queue.Queue[tuple[str, dict]]" = queue.Queue()
    final_holder: dict[str, Any] = {}

    def on_event(step: dict) -> None:
        q.put(("step", step))

    def runner() -> None:
        try:
            report = orchestrator.generate_structured_report(
                module=module,
                context=context,
                evidence=evidence,
                on_event=on_event,
                image_bytes=image_bytes,
                image_mime=image_mime,
            )
            final_holder["report"] = report
            q.put(("done", {}))
        except Exception as exc:  # noqa: BLE001
            logger.exception("Pipeline failed")
            q.put(("error", {"message": str(exc)}))

    t = threading.Thread(target=runner, daemon=True)
    t.start()

    while True:
        kind, payload = q.get()
        if kind == "step":
            yield _sse("agent", payload)
        elif kind == "done":
            yield _sse("complete", {"report": final_holder.get("report", {})})
            break
        elif kind == "error":
            yield _sse("error", payload)
            break


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "orchestration": "7-Agent Agentic AI Active (with Vision)",
        "models": {
            "vision": MODEL_VISION,
            "fast": MODEL_FAST,
            "deep": MODEL_DEEP,
        },
    }


# ---------------------------------------------------------------------------
# Streaming endpoints — the wow factor
# ---------------------------------------------------------------------------
@app.post("/api/xray/analyze/stream")
async def stream_xray(
    image: UploadFile = File(...),
    patientName: str = "Demo Patient",
    patientId: str = "XR-001",
    age: str = "",
    sex: str = "",
    clinician: str = "",
    notes: str = "",
) -> StreamingResponse:
    content, content_type = await read_image_upload(image)
    context = PatientContext(
        patientName=patientName, patientId=patientId, age=age, sex=sex,
        clinician=clinician, notes=notes,
    ).model_dump()

    def gen():
        # emit the image first so the UI can render the preview
        yield _sse("image", {
            "dataUrl": f"data:{content_type};base64,{base64.b64encode(content).decode('ascii')}",
        })
        for chunk in _stream_pipeline(
            module="X-ray analysis",
            context=context,
            evidence=[
                *patient_context_evidence(context),
            ],
            image_bytes=content,
            image_mime=content_type,
        ):
            yield chunk

    return StreamingResponse(gen(), media_type="text/event-stream")


@app.post("/api/blood/analyze/stream")
def stream_blood(request: BloodAnalysisRequest) -> StreamingResponse:
    context_dict = request.context.model_dump()
    prepared = prepare_blood_values(request.values, sex=context_dict.get("sex", ""))

    def gen():
        # emit the values table up front so the UI can show it
        yield _sse("values", {"values": prepared["values"]})
        for chunk in _stream_pipeline(
            module="Blood report analysis",
            context=context_dict,
            evidence=[
                *patient_context_evidence(context_dict),
                *prepared["evidence"],
            ],
        ):
            yield chunk

    return StreamingResponse(gen(), media_type="text/event-stream")


@app.post("/api/cancer/analyze/stream")
async def stream_cancer(
    image: UploadFile = File(...),
    patientName: str = "Demo Patient",
    patientId: str = "CA-001",
    age: str = "",
    sex: str = "",
    clinician: str = "",
    cancerType: str = "General screening",
    notes: str = "",
) -> StreamingResponse:
    content, content_type = await read_image_upload(image)
    context = PatientContext(
        patientName=patientName, patientId=patientId, age=age, sex=sex,
        clinician=clinician, notes=f"{cancerType}. {notes}".strip(),
    ).model_dump()

    def gen():
        yield _sse("image", {
            "dataUrl": f"data:{content_type};base64,{base64.b64encode(content).decode('ascii')}",
        })
        for chunk in _stream_pipeline(
            module="Cancer screening",
            context=context,
            evidence=[
                f"Screening type selected by requester: {cancerType}.",
                *patient_context_evidence(context),
            ],
            image_bytes=content,
            image_mime=content_type,
        ):
            yield chunk

    return StreamingResponse(gen(), media_type="text/event-stream")


# ---------------------------------------------------------------------------
# Non-streaming endpoints (kept for compatibility / fallback)
# ---------------------------------------------------------------------------
def _finalize(module: str, context: dict, analysis: dict) -> dict[str, Any]:
    report = save_report(module, context, analysis)
    return {"reportId": report["id"], "report": report}


@app.post("/api/xray/analyze")
async def analyze_xray(
    image: UploadFile = File(...),
    patientName: str = "Demo Patient",
    patientId: str = "XR-001",
    age: str = "",
    sex: str = "",
    clinician: str = "",
    notes: str = "",
) -> dict[str, Any]:
    content, content_type = await read_image_upload(image)
    context = PatientContext(
        patientName=patientName, patientId=patientId, age=age, sex=sex,
        clinician=clinician, notes=notes,
    ).model_dump()
    structured = orchestrator.generate_structured_report(
        module="X-ray analysis",
        context=context,
        evidence=[
            *patient_context_evidence(context),
        ],
        image_bytes=content,
        image_mime=content_type,
    )
    analysis = {
        **structured,
        "image": f"data:{content_type};base64,{base64.b64encode(content).decode('ascii')}",
        "sourceEvidence": (
            "Agent-generated from Vision Analyst's reading of the image, "
            "combined with patient context and requester notes."
        ),
    }
    return _finalize("X-ray Analysis", context, analysis)


@app.post("/api/blood/analyze")
def analyze_blood(request: BloodAnalysisRequest) -> dict[str, Any]:
    context_dict = request.context.model_dump()
    prepared = prepare_blood_values(request.values, sex=context_dict.get("sex", ""))
    structured = orchestrator.generate_structured_report(
        module="Blood report analysis",
        context=context_dict,
        evidence=[*patient_context_evidence(context_dict), *prepared["evidence"]],
    )
    analysis = {
        **structured,
        "values": prepared["values"],
        "sourceEvidence": "Agent-generated from entered blood values and patient context.",
    }
    return _finalize("Blood Report Analysis", context_dict, analysis)


@app.post("/api/cancer/analyze")
async def analyze_cancer(
    image: UploadFile = File(...),
    patientName: str = "Demo Patient",
    patientId: str = "CA-001",
    age: str = "",
    sex: str = "",
    clinician: str = "",
    cancerType: str = "General screening",
    notes: str = "",
) -> dict[str, Any]:
    content, content_type = await read_image_upload(image)
    context = PatientContext(
        patientName=patientName, patientId=patientId, age=age, sex=sex,
        clinician=clinician, notes=f"{cancerType}. {notes}".strip(),
    ).model_dump()
    structured = orchestrator.generate_structured_report(
        module="Cancer screening",
        context=context,
        evidence=[
            f"Screening type selected by requester: {cancerType}.",
            *patient_context_evidence(context),
        ],
        image_bytes=content,
        image_mime=content_type,
    )
    analysis = {
        **structured,
        "image": f"data:{content_type};base64,{base64.b64encode(content).decode('ascii')}",
        "sourceEvidence": (
            "Agent-generated from Vision Analyst's reading of the screening image, "
            "combined with patient context, screening type, and requester notes."
        ),
    }
    return _finalize("Cancer Screening", context, analysis)


@app.get("/api/reports/{report_id}")
def get_report(report_id: str) -> dict[str, Any]:
    report = reports.get(report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found. Run a new analysis first.")
    return report
