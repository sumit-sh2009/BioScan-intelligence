/**
 * @fileoverview Data contract for the BioScan Intelligence pipeline.
 * Defines the exact interfaces expected from the backend SSE stream.
 */

/**
 * @typedef {Object} PipelineEvent
 * @property {string} type - The event type: "start", "agent", "image", "values", "complete", or "error".
 * @property {number} [ts] - Timestamp of the event.
 */

/**
 * @typedef {Object} AgentEvent
 * @property {string} id - The ID of the agent (e.g., "triage", "diagnose").
 * @property {string} status - Current status: "running" or "done".
 * @property {string} [name] - Human readable name of the agent.
 * @property {string} [model] - Model used by the agent.
 * @property {Object} [output] - The structured JSON output when status is "done".
 */

/**
 * @typedef {Object} ReportPayload
 * @property {string} riskLevel - The overall risk level (Routine|Elevated|High|Critical).
 * @property {string[]} findings - Key clinical findings.
 * @property {string[]} predictableDiseases - Likely conditions.
 * @property {string[]} predictableTests - Recommended tests.
 * @property {string[]} reasoning - Step-by-step reasoning chain.
 * @property {string} narrative - Final clinician narrative.
 * @property {Object} pipeline - Output from individual agents.
 */
