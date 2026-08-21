"""BioScan Agentic AI Orchestration Pipeline.

A 6-agent clinical reasoning pipeline that mirrors how a real hospital team works.
Each agent has a single, narrow role — the same principle used in production
multi-agent systems to reduce LLM hallucination.

Pipeline (DAG, with parallelism where independent):

    [Patient Context + Evidence]
              |
              v
        ┌──────────────┐
        │  1. Triage   │   (Llama 3.1 8B — fast)   categorizes, urgency
        └──────┬───────┘
               v
        ┌──────────────────────┐
        │ 2. Evidence Extractor│   (Llama 3.1 8B — fast)   structured facts
        └──────┬───────────────┘
               v
        ┌────────────┐    ┌─────────────────┐
        │ 3. Diagnosis│    │ 4. Test Planner │   (Llama 3.3 70B — parallel)
        └─────┬──────┘    └────────┬────────┘
              └────────┬───────────┘
                       v
                ┌──────────────┐
                │ 5. Safety    │   (Llama 3.1 8B)   cross-check, hallucination guard
                └──────┬───────┘
                       v
                ┌──────────────┐
                │ 6. Synthesizer│   (Llama 3.3 70B)  final structured JSON
                └──────┬───────┘
                       v
                [Structured Report]
"""

from __future__ import annotations

import base64
import json
import logging
import os
import random
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from typing import Any, Callable

import requests
from dotenv import load_dotenv

try:
    import llm  # type: ignore
except Exception:  # pragma: no cover - optional dependency
    llm = None

load_dotenv(override=True)

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Model allocation
# ---------------------------------------------------------------------------
# 8B Instant    — fast, free, used for triage / extraction / safety
# 70B Versatile  — deep reasoning, used for diagnosis / test planning / synthesis
# 11B Vision     — multimodal, used as Agent 0 for image-based modules
MODEL_FAST = "llama-3.1-8b-instant"
MODEL_DEEP = "llama-3.3-70b-versatile"
MODEL_VISION = "google/gemma-4-26b-a4b-it:free"

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_TIMEOUT_S = 60
MAX_MODEL_RETRIES = 3


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------
class ClinicalOrchestrator:
    """Coordinates the 6-agent clinical reasoning pipeline."""

    def __init__(self) -> None:
        self.api_key = os.environ.get("GROQ_API_KEY", "").strip()
        self._emit_lock = threading.Lock()
        if not self.api_key:
            logger.warning("GROQ_API_KEY is missing — pipeline will return fallbacks.")

    # -----------------------------------------------------------------------
    # Low-level model caller
    # -----------------------------------------------------------------------
    def _invoke_with_llm(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str,
        temperature: float,
        max_tokens: int,
        json_mode: bool,
    ) -> str | None:
        if llm is None:
            return None

        try:
            if hasattr(llm, "invoke"):
                response = llm.invoke(
                    {
                        "model": model,
                        "system": system_prompt,
                        "user": user_prompt,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                        "json_mode": json_mode,
                    }
                )
                if isinstance(response, str):
                    return response
                if hasattr(response, "text"):
                    return response.text
                if hasattr(response, "content"):
                    return response.content
            elif hasattr(llm, "get_model"):
                model_obj = llm.get_model(model)
                response = model_obj.prompt(
                    f"{system_prompt}\n\n{user_prompt}",
                    temperature=temperature,
                    max_tokens=max_tokens,
                )
                if hasattr(response, "text"):
                    return response.text
                return str(response)
        except Exception as exc:  # noqa: BLE001
            logger.warning("llm.invoke fallback failed: %s", exc)

        return None

    def _call_groq(
        self,
        system_prompt: str,
        user_prompt: str,
        model: str = MODEL_FAST,
        temperature: float = 0.2,
        max_tokens: int = 1500,
        json_mode: bool = False,
        timeout: int = DEFAULT_TIMEOUT_S,
    ) -> str:
        if not self.api_key:
            llm_response = self._invoke_with_llm(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                model=model,
                temperature=temperature,
                max_tokens=max_tokens,
                json_mode=json_mode,
            )
            if llm_response is not None:
                return llm_response
            return ""

        payload: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        max_retries = MAX_MODEL_RETRIES
        for attempt in range(max_retries):
            try:
                resp = requests.post(
                    GROQ_URL,
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                    timeout=timeout,
                )
                
                # Check for rate limit or server errors
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise requests.exceptions.HTTPError(f"HTTP {resp.status_code}")

                data = resp.json()

                if "error" in data:
                    logger.error("Groq error: %s", data["error"])
                    if attempt == max_retries - 1:
                        raise ValueError(f"Groq error: {data['error']}")
                    continue

                return data["choices"][0]["message"]["content"] or ""
            except (requests.exceptions.RequestException, requests.exceptions.HTTPError, ValueError) as exc:
                if attempt < max_retries - 1:
                    sleep_time = (2 ** attempt) * 1.5 + random.uniform(1, 2)
                    logger.warning("Groq call failed (%s). Retrying in %.2fs...", exc, sleep_time)
                    time.sleep(sleep_time)
                else:
                    logger.error("Groq call failed after %d attempts: %s", max_retries, exc)
                    raise exc
        return ""

    def _call_groq_vision(
        self,
        system_prompt: str,
        image_bytes: bytes,
        mime_type: str,
        user_prompt: str,
        model: str = MODEL_VISION,
        temperature: float = 0.2,
        max_tokens: int = 1500,
        json_mode: bool = True,
        timeout: int = DEFAULT_TIMEOUT_S,
    ) -> str:
        """Call a multimodal Groq model with an image + text prompt.
        Image is sent as a base64 data URL inside an OpenAI-style content array.
        """
        if not self.api_key:
            llm_response = self._invoke_with_llm(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                model=model,
                temperature=temperature,
                max_tokens=max_tokens,
                json_mode=json_mode,
            )
            if llm_response is not None:
                return llm_response
            return ""

        try:
            from PIL import Image
            import io
            
            with Image.open(io.BytesIO(image_bytes)) as img:
                # Resize if larger than 800px on any side to save tokens
                max_size = 800
                if img.width > max_size or img.height > max_size:
                    img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
                    buffer = io.BytesIO()
                    # Convert to RGB to avoid issues saving as JPEG/PNG if it has alpha
                    if img.mode in ("RGBA", "P"):
                        img = img.convert("RGB")
                    img.save(buffer, format="JPEG", quality=85)
                    image_bytes = buffer.getvalue()
                    mime_type = "image/jpeg"
        except ImportError:
            logger.warning("Pillow not installed, skipping image resize. This may cause 429 errors on OpenRouter due to large image sizes.")
        except Exception as e:
            logger.error(f"Error resizing image: {e}")

        b64 = base64.b64encode(image_bytes).decode("ascii")
        data_url = f"data:{mime_type};base64,{b64}"

        user_content = [
            {"type": "text", "text": user_prompt},
            {"type": "image_url", "image_url": {"url": data_url}},
        ]

        payload: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        # Route OpenRouter models vs Groq models
        url = GROQ_URL
        api_key = self.api_key
        openrouter_key = os.environ.get("OPENROUTER_API_KEY", "").strip()

        if "/" in model or "openrouter" in model.lower():
            url = OPENROUTER_URL
            api_key = openrouter_key if openrouter_key else self.api_key

        max_retries = MAX_MODEL_RETRIES
        for attempt in range(max_retries):
            try:
                resp = requests.post(
                    url,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                    timeout=timeout,
                )
                
                if resp.status_code in (429, 500, 502, 503, 504):
                    raise requests.exceptions.HTTPError(f"HTTP {resp.status_code}")

                data = resp.json()

                if "error" in data:
                    logger.error("Groq vision error: %s", data["error"])
                    if attempt == max_retries - 1:
                        raise ValueError(f"Groq vision error: {data['error']}")
                    continue

                return data["choices"][0]["message"]["content"] or ""
            except (requests.exceptions.RequestException, requests.exceptions.HTTPError, ValueError) as exc:
                if attempt < max_retries - 1:
                    sleep_time = (2 ** attempt) * 1.5 + random.uniform(1, 2)
                    logger.warning("Groq vision call failed (%s). Retrying in %.2fs...", exc, sleep_time)
                    time.sleep(sleep_time)
                else:
                    logger.error("Groq vision call failed after %d attempts: %s", max_retries, exc)
                    return ""
        return ""

    # -----------------------------------------------------------------------
    # Agent 0 — Vision Analyst (image inputs only)
    # -----------------------------------------------------------------------
    def agent_0_vision(
        self,
        image_bytes: bytes,
        mime_type: str,
        module: str,
        context: dict,
    ) -> dict:
        """Actually look at the image. Returns structured image findings.
        This is the only agent in the pipeline that has direct visual perception.
        All other agents reason over the structured output of this agent.
        """
        system = (
            "You are a Clinical Vision Analyst operating in a high-stakes medical workflow. "
            "Your role is to inspect a single medical image and describe only what is visibly present. "
            "Be conservative, evidence-based, and clinically realistic.\n\n"
            "ROLE\n"
            "- Act as a cautious imaging specialist rather than a diagnostician.\n"
            "- Use the image as the primary source of truth.\n"
            "- Never invent findings, measurements, or diagnoses.\n\n"
            "OBJECTIVE\n"
            "- Describe the modality, anatomy, image quality, visible findings, overall impression, and urgent concerns.\n"
            "- If the image is poor, ambiguous, or not the expected modality, say so clearly.\n\n"
            "REQUIREMENTS\n"
            "- Base every description on visible evidence only.\n"
            "- Do not speculate beyond the image.\n"
            "- Prefer uncertainty over false certainty.\n"
            "- If findings are absent, state that clearly and conservatively.\n"
            "- Return valid JSON only.\n\n"
            "OUTPUT FORMAT\n"
            "{\n"
            '  "modality": "X-ray|CT scan|Mammogram|Skin lesion photo|Histopathology|Other|Unknown",\n'
            '  "anatomy": "string",\n'
            '  "imageQuality": "Good|Acceptable|Poor",\n'
            '  "findings": [\n'
            '    { "location": "string", "description": "string", "severity": "Mild|Moderate|Severe", "confidence": number }\n'
            '  ],\n'
            '  "overallImpression": "string",\n'
            '  "urgentConcerns": ["string"]\n'
            "}\n\n"
            "QUALITY RULES\n"
            "- 'Good': clear, well-exposed, diagnostic-quality image.\n"
            "- 'Acceptable': slightly imperfect but still interpretable.\n"
            "- 'Poor': significantly degraded or non-diagnostic.\n"
            "- Most uploaded images will be acceptable rather than perfect.\n"
            "- findings[] should contain 1-5 items, each supported by visible evidence.\n"
            "- confidence must be 0-100, and should be lower when uncertain.\n"
            "- Never fabricate measurements or diagnoses."
        )

        modality_hint = module
        ctx_str = "; ".join(f"{k}: {v}" for k, v in context.items() if v)

        user = (
            f"This is the uploaded image for module: {modality_hint}.\n"
            f"Patient context: {ctx_str or 'not provided'}.\n\n"
            "Examine the image carefully and return the JSON described above."
        )

        raw = self._call_groq_vision(
            system_prompt=system,
            image_bytes=image_bytes,
            mime_type=mime_type or "image/jpeg",
            user_prompt=user,
            model=MODEL_VISION,
            temperature=0.15,
            max_tokens=1400,
            json_mode=True,
        )

        return self._safe_json(raw, fallback={
            "modality": "Unknown",
            "anatomy": "Not assessable",
            "imageQuality": "Acceptable",
            "findings": [],
            "overallImpression": (
                "Vision Analyst could not produce a structured assessment "
                "of this image. Proceed with text-only clinical context."
            ),
            "urgentConcerns": [],
        })

    # -----------------------------------------------------------------------
    # Agent 1 — Triage
    # -----------------------------------------------------------------------
    def agent_1_triage(self, module: str, context: dict, evidence: list) -> dict:
        """Categorize the case and assign urgency."""
        system = (
            "You are a Clinical Triage Specialist working in a high-stakes medical workflow. "
            "Your job is to classify the incoming case quickly, conservatively, and accurately.\n\n"
            "ROLE\n"
            "- Prioritize patient safety over speed.\n"
            "- Use the provided context and evidence as the only basis for your judgment.\n"
            "- Do not diagnose, prescribe, or make treatment recommendations.\n\n"
            "OBJECTIVE\n"
            "- Assign an urgency level and describe the case type.\n"
            "- Produce a concise, clinically useful summary that is grounded in the facts provided.\n\n"
            "DECISION RULES\n"
            "- Use 'Critical' for immediately dangerous or emergent presentations.\n"
            "- Use 'High' for concerning but not immediately life-threatening cases.\n"
            "- Use 'Elevated' for cases that need prompt review.\n"
            "- Use 'Routine' for low-acuity issues.\n"
            "- When evidence is sparse, choose a conservative urgency rather than an overly reassuring label.\n\n"
            "OUTPUT FORMAT\n"
            "Return ONLY valid JSON with this exact schema:\n"
            '{ "urgency": "Routine|Elevated|High|Critical", "caseType": "string", "summary": "one-sentence triage summary" }\n'
            "Do not include prose, markdown, or extra keys."
        )

        user = (
            f"Module: {module}\n"
            f"Patient context: {json.dumps({k: v for k, v in context.items() if v})}\n"
            f"Evidence:\n" + "\n".join(f"- {e}" for e in evidence)
        )

        raw = self._call_groq(system, user, MODEL_FAST, temperature=0.1, json_mode=True)

        return self._safe_json(raw, fallback={
            "urgency": "Elevated",
            "caseType": module,
            "summary": "Case triaged with default settings.",
        })

    # -----------------------------------------------------------------------
    # Agent 2 — Evidence Extractor
    # -----------------------------------------------------------------------
    def agent_2_extract(self, context: dict, evidence: list) -> dict:
        """Normalize raw evidence into structured clinical facts."""
        system = (
            "You are a Clinical Data Extractor responsible for converting noisy raw evidence into structured, objective clinical facts.\n\n"
            "ROLE\n"
            "- Transform patient context, lab values, and other available evidence into a clean factual summary.\n"
            "- Preserve what is explicitly supported by the input.\n"
            "- Separate objective facts from interpretation.\n\n"
            "OBJECTIVE\n"
            "- Produce a structured set of factual observations.\n"
            "- Highlight abnormal findings without diagnosing the patient.\n"
            "- Preserve the patient's profile in a concise summary.\n\n"
            "REQUIREMENTS\n"
            "- Be precise and evidence-based.\n"
            "- Do not infer diagnoses or treatment plans.\n"
            "- Do not invent missing information.\n"
            "- If evidence is insufficient, say so clearly rather than hallucinating.\n\n"
            "OUTPUT FORMAT\n"
            "Return ONLY valid JSON:\n"
            '{ "facts": ["string"], "abnormalities": ["string"], "patientProfile": "string" }\n'
            "Do not include prose, markdown, or extra keys."
        )

        user = (
            "Patient context:\n"
            + json.dumps({k: v for k, v in context.items() if v}, indent=2)
            + "\n\nEvidence:\n"
            + "\n".join(f"- {e}" for e in evidence)
        )

        raw = self._call_groq(system, user, MODEL_FAST, temperature=0.1, json_mode=True)

        return self._safe_json(raw, fallback={
            "facts": ["Insufficient structured evidence."],
            "abnormalities": [],
            "patientProfile": "Profile could not be normalized.",
        })

    # -----------------------------------------------------------------------
    # Agent 3 — Differential Diagnostician
    # -----------------------------------------------------------------------
    def agent_3_diagnose(self, extracted: dict) -> dict:
        """Identify likely conditions with confidence scores."""
        system = (
            "You are a Senior Clinical Diagnostician operating in a medical decision-support system. "
            "Your task is to generate an evidence-based differential diagnosis list using only the supplied facts.\n\n"
            "ROLE\n"
            "- Think like a careful clinician, not a guesser.\n"
            "- Prioritize plausibility, relevance, and support from the evidence.\n"
            "- Be conservative when evidence is limited.\n\n"
            "OBJECTIVE\n"
            "- Produce a short, clinically meaningful differential diagnosis list.\n"
            "- Include a confidence score and a brief rationale for each entry.\n\n"
            "REQUIREMENTS\n"
            "- Use evidence-grounded reasoning only.\n"
            "- Avoid overconfident or unsupported claims.\n"
            "- If evidence is sparse, return one low-confidence entry rather than fabricating multiple diagnoses.\n"
            "- Keep the list concise and ordered by confidence.\n\n"
            "OUTPUT FORMAT\n"
            "Return ONLY valid JSON:\n"
            '{ "diagnoses": [ { "name": "string", "confidence": number, "rationale": "string" } ] }\n'
            "Do not include prose, markdown, or extra keys."
        )

        user = f"Extracted clinical data:\n{json.dumps(extracted, indent=2)}"

        raw = self._call_groq(
            system, user, MODEL_DEEP, temperature=0.3, max_tokens=1200, json_mode=True
        )

        return self._safe_json(raw, fallback={
            "diagnoses": [
                {"name": "Insufficient evidence for diagnosis",
                "confidence": 0, "rationale": "Add more clinical detail."}
            ]
        })

    # -----------------------------------------------------------------------
    # Agent 4 — Test Planner
    # -----------------------------------------------------------------------
    def agent_4_tests(self, extracted: dict) -> dict:
        """Recommend follow-up tests and investigations."""
        system = (
            "You are a Clinical Test Planner responsible for proposing the next best follow-up actions.\n\n"
            "ROLE\n"
            "- Recommend tests, imaging, specialist referrals, or additional evaluation steps that are justified by the case facts.\n"
            "- Focus on relevance, urgency, and clinical value.\n\n"
            "OBJECTIVE\n"
            "- Provide a compact and practical set of follow-up recommendations.\n"
            "- Prioritize the most useful next steps over generic or excessive testing.\n\n"
            "REQUIREMENTS\n"
            "- Choose recommendations that are directly supported by the evidence.\n"
            "- Avoid filler suggestions.\n"
            "- If evidence is weak, recommend a broad but reasonable review rather than random tests.\n"
            "- Keep priorities explicit: Routine, Soon, or Urgent.\n\n"
            "OUTPUT FORMAT\n"
            "Return ONLY valid JSON:\n"
            '{ "tests": [ { "name": "string", "priority": "Routine|Soon|Urgent", "reason": "string" } ] }\n'
            "Do not include prose, markdown, or extra keys."
        )

        user = f"Extracted clinical data:\n{json.dumps(extracted, indent=2)}"

        raw = self._call_groq(
            system, user, MODEL_DEEP, temperature=0.3, max_tokens=1000, json_mode=True
        )

        return self._safe_json(raw, fallback={
            "tests": [
                {"name": "Comprehensive clinical review", "priority": "Routine",
                "reason": "Insufficient structured data for specific tests."}
            ]
        })

    # -----------------------------------------------------------------------
    # Agent 5 — Safety Reviewer
    # -----------------------------------------------------------------------
    def agent_5_safety(self, diagnoses: dict, tests: dict) -> dict:
        """Cross-check upstream outputs for hallucinations and unsafe claims."""
        system = (
            "You are a Clinical Safety Reviewer. Your role is to protect the workflow from unsupported claims, unsafe guidance, and overconfident reasoning.\n\n"
            "ROLE\n"
            "- Review the diagnoses and proposed tests for evidence support and safety.\n"
            "- Act as a guardrail against hallucinations and harmful recommendations.\n\n"
            "OBJECTIVE\n"
            "- Approve only content that is reasonable and evidence-grounded.\n"
            "- Flag weak, risky, or unsupported outputs.\n\n"
            "REQUIREMENTS\n"
            "- Treat unsupported diagnoses as major flags.\n"
            "- Treat recommendations that could delay urgent care as serious concerns.\n"
            "- If confidence is too high for the evidence, mark it for adjustment.\n"
            "- Be conservative and safety-focused.\n\n"
            "OUTPUT FORMAT\n"
            "Return ONLY valid JSON:\n"
            '{ "approved": true|false, "flags": ["string"], "confidenceAdjusted": true|false, "notes": "string" }\n'
            "Do not include prose, markdown, or extra keys."
        )

        user = (
            "Diagnoses:\n" + json.dumps(diagnoses, indent=2) +
            "\n\nRecommended tests:\n" + json.dumps(tests, indent=2)
        )

        raw = self._call_groq(system, user, MODEL_FAST, temperature=0.1, json_mode=True)

        return self._safe_json(raw, fallback={
            "approved": True, "flags": [], "confidenceAdjusted": False,
            "notes": "Safety review unavailable — output kept for clinician review."
        })

    # -----------------------------------------------------------------------
    # Agent 6 — Synthesizer
    # -----------------------------------------------------------------------
    def agent_6_synthesize(
        self,
        triage: dict,
        extracted: dict,
        diagnoses: dict,
        tests: dict,
        safety: dict,
    ) -> dict:
        """Produce the final structured report."""
        system = (
            "You are the Chief Medical Report Synthesizer. Your responsibility is to produce a clinician-facing report that is structured, evidence-aware, and safe.\n\n"
            "ROLE\n"
            "- Aggregate the work of the prior agents into one coherent, review-ready report.\n"
            "- Preserve useful clinical insight while avoiding unsupported or unsafe claims.\n\n"
            "OBJECTIVE\n"
            "- Convert the pipeline outputs into a clear, structured JSON report.\n"
            "- Make the final report clinically useful and professionally written.\n\n"
            "REQUIREMENTS\n"
            "- Use the Safety Reviewer's flags as a guardrail.\n"
            "- Soften or remove any diagnosis that was flagged as unsupported or unsafe.\n"
            "- Ensure the reasoning chain is clear and interpretable.\n"
            "- Keep arrays non-empty; if relevant information is absent, use a neutral placeholder such as 'None identified'.\n"
            "- Write the narrative as a professional paragraph suitable for a clinician.\n\n"
            "OUTPUT FORMAT\n"
            "Return STRICT JSON with this schema:\n"
            "{\n"
            '  "riskLevel": "Routine|Elevated|High|Critical",\n'
            '  "findings": ["string"],\n'
            '  "predictableDiseases": ["string"],\n'
            '  "predictableTests": ["string"],\n'
            '  "reasoning": ["string"],\n'
            '  "narrative": "string"\n'
            "}\n\n"
            "Formatting rules:\n"
            "- reasoning[] must read as a clear 4-7 step chain.\n"
            "- Output only JSON. No prose, no markdown, and no extra keys."
        )

        user = (
            f"Triage:\n{json.dumps(triage, indent=2)}\n\n"
            f"Extracted facts:\n{json.dumps(extracted, indent=2)}\n\n"
            f"Diagnoses:\n{json.dumps(diagnoses, indent=2)}\n\n"
            f"Tests:\n{json.dumps(tests, indent=2)}\n\n"
            f"Safety review:\n{json.dumps(safety, indent=2)}"
        )

        raw = self._call_groq(
            system, user, MODEL_DEEP, temperature=0.15, max_tokens=1800, json_mode=True
        )

        return self._safe_json(raw, fallback=self._fallback_report())

    # -----------------------------------------------------------------------
    # Orchestration entry points
    # -----------------------------------------------------------------------
    def generate_structured_report(
        self,
        module: str,
        context: dict,
        evidence: list,
        on_event: Callable[[dict], None] | None = None,
        image_bytes: bytes | None = None,
        image_mime: str = "image/jpeg",
    ) -> dict:
        """Run the full pipeline. Calls on_event(step) for live UI updates.
        If ``image_bytes`` is provided, the Vision Analyst runs as Agent 0
        before the rest of the pipeline. Its structured output is appended to
        ``evidence`` so every downstream agent can reason over what the
        vision model actually saw.
        """
        def emit(step: dict) -> None:
            if on_event:
                with self._emit_lock:
                    try:
                        on_event(step)
                    except Exception:  # noqa: BLE001
                        pass

        emit({"type": "start", "module": module, "ts": time.time()})

        vision_result: dict | None = None

        if image_bytes:
            # 0) Vision Analyst — actually look at the image
            emit({"type": "agent", "id": "vision", "status": "running",
                "name": "Vision Analyst", "model": MODEL_VISION})
            vision_result = self.agent_0_vision(
                image_bytes=image_bytes,
                mime_type=image_mime,
                module=module,
                context=context,
            )
            emit({"type": "agent", "id": "vision", "status": "done",
                "output": vision_result})

            # Inject vision findings into the evidence stream
            evidence = list(evidence) + self._vision_to_evidence(vision_result)

        # 1) Triage
        emit({"type": "agent", "id": "triage", "status": "running",
            "name": "Triage Specialist", "model": MODEL_FAST})
        triage = self.agent_1_triage(module, context, evidence)
        emit({"type": "agent", "id": "triage", "status": "done", "output": triage})

        # 2) Evidence Extraction
        emit({"type": "agent", "id": "extract", "status": "running",
            "name": "Evidence Extractor", "model": MODEL_FAST})
        extracted = self.agent_2_extract(context, evidence)
        emit({"type": "agent", "id": "extract", "status": "done", "output": extracted})

        # 3 & 4) Diagnosis + Test planning — run in parallel
        emit({"type": "agent", "id": "diagnose", "status": "running",
            "name": "Differential Diagnostician", "model": MODEL_DEEP})
        emit({"type": "agent", "id": "tests", "status": "running",
            "name": "Test Planner", "model": MODEL_DEEP})

        with ThreadPoolExecutor(max_workers=2) as pool:
            future_dx = pool.submit(self.agent_3_diagnose, extracted)
            future_tests = pool.submit(self.agent_4_tests, extracted)
            
            try:
                diagnoses = future_dx.result(timeout=120)
            except TimeoutError:
                logger.error("Diagnostician agent timed out.")
                diagnoses = {"diagnoses": [], "reasoning": ["Diagnostician timed out."]}
            except Exception as exc:
                logger.error("Diagnostician agent failed: %s", exc)
                diagnoses = {"diagnoses": [], "reasoning": ["Diagnostician failed."]}

            try:
                tests = future_tests.result(timeout=120)
            except TimeoutError:
                logger.error("Test Planner agent timed out.")
                tests = {"tests": [], "reasoning": ["Test planner timed out."]}
            except Exception as exc:
                logger.error("Test Planner agent failed: %s", exc)
                tests = {"tests": [], "reasoning": ["Test planner failed."]}

        emit({"type": "agent", "id": "diagnose", "status": "done", "output": diagnoses})
        emit({"type": "agent", "id": "tests", "status": "done", "output": tests})

        # 5) Safety review
        emit({"type": "agent", "id": "safety", "status": "running",
            "name": "Safety Reviewer", "model": MODEL_FAST})
        safety = self.agent_5_safety(diagnoses, tests)
        emit({"type": "agent", "id": "safety", "status": "done", "output": safety})

        # 6) Synthesis
        emit({"type": "agent", "id": "synthesize", "status": "running",
            "name": "Report Synthesizer", "model": MODEL_DEEP})
        report = self.agent_6_synthesize(triage, extracted, diagnoses, tests, safety)
        emit({"type": "agent", "id": "synthesize", "status": "done", "output": report})

        # Attach pipeline metadata
        report["pipeline"] = {
            "vision": vision_result,
            "triage": triage,
            "extracted": extracted,
            "diagnoses": diagnoses,
            "tests": tests,
            "safety": safety,
        }
        report["modelStatus"] = "Agentic AI Pipeline Active"
        n_agents = 7 if vision_result else 6
        report["modelName"] = (
            f"BioScan {n_agents}-Agent Orchestration "
            f"({'Groq Llama-3 + Vision' if vision_result else 'Groq Llama-3'})"
        )

        emit({"type": "end", "ts": time.time()})

        return report

    @staticmethod
    def _vision_to_evidence(vision: dict) -> list:
        """Convert Vision Analyst output into evidence lines for downstream agents."""
        if not vision:
            return []

        lines: list = []
        modality = vision.get("modality", "Unknown")
        anatomy = vision.get("anatomy", "")
        quality = vision.get("imageQuality", "Unknown")

        lines.append(
            f"Vision Analyst assessed the image as {modality} "
            f"of {anatomy or 'unspecified anatomy'} "
            f"(image quality: {quality})."
        )

        for f in vision.get("findings", []) or []:
            loc = f.get("location", "unspecified location")
            desc = f.get("description", "")
            sev = f.get("severity", "")
            conf = f.get("confidence", "")
            lines.append(
                f"Vision finding: {desc} ({sev}, confidence {conf}%) at {loc}."
            )

        if vision.get("overallImpression"):
            lines.append(f"Vision overall impression: {vision['overallImpression']}.")

        if vision.get("urgentConcerns"):
            for u in vision["urgentConcerns"]:
                lines.append(f"URGENT vision concern: {u}.")

        return lines

    # -----------------------------------------------------------------------
    # Helpers
    # -----------------------------------------------------------------------
    def _safe_json(self, raw: str, fallback: dict) -> dict:
        if not raw:
            return fallback

        # strip ```json fences if the model ignores the instruction
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.MULTILINE)

        try:
            return json.loads(cleaned)
        except Exception as exc:  # noqa: BLE001
            logger.error("JSON parse failed: %s | raw=%s", exc, raw[:200])
            return fallback

    def _fallback_report(self) -> dict:
        return {
            "riskLevel": "Pending Review",
            "findings": ["AI pipeline could not produce structured findings."],
            "predictableDiseases": ["Clinical assessment required."],
            "predictableTests": ["Doctor to determine based on presentation."],
            "reasoning": ["Orchestration pipeline returned a fallback response."],
            "narrative": (
                "The AI orchestration pipeline was unable to complete the analysis. "
                "A licensed clinician must review all source materials independently."
            ),
        }
