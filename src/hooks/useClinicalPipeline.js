import { useReducer, useRef, useCallback } from "react";
import { buildMockAgentStates, buildMockClinicalReport } from "../mockReports";

const API_BASE = "";

function shouldUseFixedFallback(analysisData) {
  if (!analysisData || typeof analysisData !== "object") return true;
  const risk = (analysisData.riskLevel || "").toLowerCase();
  const narrative = (analysisData.narrative || "").toLowerCase();
  const findings = (analysisData.findings || []).join(" ").toLowerCase();
  const reasoning = (analysisData.reasoning || []).join(" ").toLowerCase();

  return (
    risk === "pending review" ||
    narrative.includes("unable to complete") ||
    findings.includes("could not produce structured findings") ||
    reasoning.includes("fallback response")
  );
}

const initialState = {
  streaming: false,
  agentStates: {},
  streamError: "",
  streamImage: "",
  streamValues: null,
  finalReport: null,
};

function pipelineReducer(state, action) {
  switch (action.type) {
    case "START":
      return {
        ...initialState,
        streaming: true,
      };
    case "AGENT_EVENT":
      return {
        ...state,
        agentStates: {
          ...state.agentStates,
          [action.payload.id]: action.payload,
        },
      };
    case "IMAGE_EVENT":
      return { ...state, streamImage: action.payload };
    case "VALUES_EVENT":
      return { ...state, streamValues: action.payload };
    case "ERROR":
      return { ...state, streamError: action.payload, streaming: false };
    case "COMPLETE":
      return { 
        ...state, 
        streaming: false,
        finalReport: {
          ...action.payload,
          analysis: {
            ...action.payload.analysis,
            image: state.streamImage,
            values: state.streamValues,
          }
        } 
      };
    case "FALLBACK": {
      const mockAgents = buildMockAgentStates(action.payload.tabId);
      return {
        ...state,
        streaming: false,
        streamError: "",
        agentStates: mockAgents,
        finalReport: {
          ...action.payload.report,
          analysis: {
            ...action.payload.report.analysis,
            image: state.streamImage || action.payload.report.analysis.image,
            values: state.streamValues || action.payload.report.analysis.values,
          }
        }
      };
    }
    case "FINISH_STREAM":
      return { ...state, streaming: false };
    case "RESET":
      return initialState;
    default:
      return state;
  }
}

export function useClinicalPipeline() {
  const [state, dispatch] = useReducer(pipelineReducer, initialState);
  const cancelRef = useRef(null);
  const runIdRef = useRef(0);
  const fallbackRef = useRef(false);
  const rafIdsRef = useRef(new Set());

  const cancelStream = useCallback(() => {
    if (cancelRef.current) cancelRef.current.abort();
    runIdRef.current += 1;
    fallbackRef.current = false;
    rafIdsRef.current.forEach((id) => cancelAnimationFrame(id));
    rafIdsRef.current.clear();
    dispatch({ type: "FINISH_STREAM" });
  }, []);

  const reset = useCallback(() => {
    if (cancelRef.current) cancelRef.current.abort();
    runIdRef.current += 1;
    fallbackRef.current = false;
    rafIdsRef.current.forEach((id) => cancelAnimationFrame(id));
    rafIdsRef.current.clear();
    dispatch({ type: "RESET" });
  }, []);

  const startStream = useCallback(async ({ currentTab, image, context, cancerType, bloodValues, forceMock = false, fallbackReason = "", fallbackImage = "" }) => {
    dispatch({ type: "START" });
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    fallbackRef.current = false;
    rafIdsRef.current.forEach((id) => cancelAnimationFrame(id));
    rafIdsRef.current.clear();
    
    const controller = new AbortController();
    cancelRef.current = controller;

    let body;
    let headers = {};

    if (currentTab.id === "blood") {
      body = JSON.stringify({ context, values: bloodValues });
      headers["Content-Type"] = "application/json";
    } else {
      const fd = new FormData();
      if (image) fd.append("image", image);
      Object.entries(context).forEach(([k, v]) => fd.append(k, v));
      if (currentTab.id === "oncology") fd.append("cancerType", cancerType);
      body = fd;
    }

    const triggerFallback = (reason = "") => {
      if (runIdRef.current !== runId || fallbackRef.current) return;
      fallbackRef.current = true;
      const synthesizedReport = buildMockClinicalReport(currentTab.id, currentTab.label, context, {
        image: fallbackImage,
        reason: reason || fallbackReason,
      });
      if (synthesizedReport) {
        dispatch({ type: "FALLBACK", payload: { report: synthesizedReport, tabId: currentTab.id } });
      } else {
        dispatch({ type: "ERROR", payload: "Network error during analysis." });
      }
    };

    if (forceMock) {
      triggerFallback(fallbackReason || "Fixed demo fallback requested.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}${currentTab.endpoint}`, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });
      
      if (!res.ok || !res.body) {
        throw new Error(`Stream failed (${res.status})`);
      }
      
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let receivedComplete = false;
      let receivedError = false;

      const handleEvent = (eventName, dataStr) => {
        if (runIdRef.current !== runId || fallbackRef.current) return;
        let payload = {};
        try {
          payload = JSON.parse(dataStr);
        } catch {
          return;
        }

        if (eventName === "complete") receivedComplete = true;
        if (eventName === "error") receivedError = true;
        
        const rafId = requestAnimationFrame(() => {
          rafIdsRef.current.delete(rafId);
          if (runIdRef.current !== runId || fallbackRef.current) return;
          switch(eventName) {
            case "agent":
              dispatch({ type: "AGENT_EVENT", payload });
              break;
            case "image":
              dispatch({ type: "IMAGE_EVENT", payload: payload.dataUrl || "" });
              break;
            case "values":
              dispatch({ type: "VALUES_EVENT", payload: payload.values || [] });
              break;
            case "error":
              console.warn("Pipeline error, triggering fallback...", payload.message);
              triggerFallback(payload.message || "Live AI pipeline error.");
              break;
            case "complete": {
              const analysisData = payload.report || {};
              if (shouldUseFixedFallback(analysisData)) {
                triggerFallback("Live AI pipeline completed with fallback-only content.");
                break;
              }
              const synthesizedReport = {
                id: analysisData.id || `stream-${Date.now()}`,
                module: currentTab.label,
                context: context,
                analysis: analysisData,
                disclaimer: "AI output is assistive only. A licensed doctor or specialist must confirm findings, diagnosis, and treatment decisions.",
                doctorReview: { status: "Pending Doctor Review" },
              };
              dispatch({ type: "COMPLETE", payload: synthesizedReport });
              break;
            }
            default:
              break;
          }
        });
        rafIdsRef.current.add(rafId);
      };

      const flushEvents = (chunk) => {
        buffer += chunk;
        if (buffer.length > 500_000) {
          throw new Error("Stream buffer exceeded safe memory limit.");
        }
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";
        for (const block of events) {
          const lines = block.split("\n");
          let eventName = "message";
          let dataLines = [];
          for (const line of lines) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length) handleEvent(eventName, dataLines.join("\n"));
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        flushEvents(decoder.decode(value, { stream: true }));
      }

      if (buffer.trim()) {
        flushEvents("\n\n");
      }

      if (!receivedComplete && !receivedError) {
        triggerFallback("Live stream ended before producing a final report.");
      }
      
    } catch (err) {
      if (err.name !== "AbortError") {
        console.warn("Fetch error, triggering fallback...", err);
        triggerFallback(err.message || "Network error during analysis.");
      }
    } finally {
      if (runIdRef.current === runId && !fallbackRef.current) {
        dispatch({ type: "FINISH_STREAM" });
      }
      if (cancelRef.current === controller) {
        cancelRef.current = null;
      }
    }
  }, []);

  const setError = useCallback((msg) => {
    dispatch({ type: "ERROR", payload: msg });
  }, []);

  return {
    ...state,
    startStream,
    cancelStream,
    reset,
    setError,
  };
}
