const DISCLAIMER =
  "AI output is assistive only. A licensed doctor or specialist must confirm findings, diagnosis, and treatment decisions.";

export const MOCK_REPORTS = {
  radiology: {
    id: "radiology-fixed-demo",
    riskLevel: "High",
    confidence: 95,
    findings: [
      "Acute displaced fractures are identified through the mid-shaft radius and ulna.",
      "Cortical disruption and angulation are visible at both fracture sites.",
      "Adjacent soft tissue swelling is present around the injured forearm."
    ],
    predictableDiseases: [
      "Displaced mid-shaft radius and ulna fracture",
      "Traumatic soft tissue contusion",
      "Neurovascular compromise to be excluded clinically"
    ],
    predictableTests: [
      "Urgent orthopedic evaluation",
      "Post-reduction forearm X-ray",
      "Distal pulse, sensation, and capillary refill assessment"
    ],
    narrative:
      "The fixed radiology demo case is most consistent with an acute displaced both-bone forearm fracture involving the radius and ulna. The report prioritizes urgent orthopedic review, immobilization, pain control, and post-reduction imaging. Neurovascular status should be documented by the treating clinician before and after immobilization.",
    sourceEvidence:
      "Fixed demo report generated when the live AI pipeline is unavailable or reaches retry limits.",
    shortReports: {
      vision: "OpenRouter Gemma Vision reviewed the forearm image and identified displaced radius and ulna shaft fractures.",
      triage: "High urgency: traumatic forearm deformity with suspected both-bone fracture.",
      extract: "Extracted cortical disruption, angulation, and surrounding soft tissue swelling.",
      diagnose: "Primary consideration: displaced mid-shaft radius and ulna fracture.",
      tests: "Recommended urgent orthopedic review, immobilization, and post-reduction imaging.",
      safety: "Safety check passed with clinician review required for neurovascular status.",
      synthesize: "Synthesized final orthopedic radiology report for the fixed demo case."
    },
    pipeline: {
      vision: {
        modality: "X-ray",
        anatomy: "Forearm, radius and ulna",
        imageQuality: "Good",
        findings: [
          {
            location: "Mid-shaft radius",
            description: "Complete displaced cortical break with angulation.",
            severity: "Severe",
            confidence: 95
          },
          {
            location: "Mid-shaft ulna",
            description: "Complete fracture with displacement adjacent to radial shaft injury.",
            severity: "Severe",
            confidence: 93
          },
          {
            location: "Peri-fracture soft tissue",
            description: "Soft tissue swelling surrounding the fracture region.",
            severity: "Moderate",
            confidence: 84
          }
        ],
        overallImpression:
          "Acute displaced both-bone forearm fracture requiring urgent orthopedic management.",
        urgentConcerns: ["Assess distal neurovascular status and immobilize promptly."]
      },
      triage: {
        urgency: "High",
        caseType: "Radiology Trauma",
        summary:
          "Acute displaced radius and ulna shaft fractures requiring prompt orthopedic intervention."
      },
      extracted: {
        facts: [
          "Trauma after fall on outstretched arm.",
          "Severe localized mid-forearm pain.",
          "Visible deformity with swelling."
        ],
        abnormalities: [
          "Displaced radial shaft fracture.",
          "Displaced ulnar shaft fracture.",
          "Soft tissue swelling around the fracture site."
        ],
        patientProfile: "Adult male with acute traumatic forearm injury."
      },
      diagnoses: {
        diagnoses: [
          {
            name: "Displaced mid-shaft radius and ulna fracture",
            confidence: 95,
            rationale:
              "Visible complete cortical disruption and displacement of both forearm bones."
          },
          {
            name: "Traumatic soft tissue contusion",
            confidence: 68,
            rationale:
              "Soft tissue swelling surrounds the fracture region after trauma."
          }
        ]
      },
      tests: {
        tests: [
          {
            name: "Orthopedic surgery consultation",
            priority: "Urgent",
            reason: "Displaced both-bone forearm fractures may require reduction or fixation."
          },
          {
            name: "Post-reduction forearm X-ray",
            priority: "Soon",
            reason: "Confirm alignment after splinting or reduction."
          },
          {
            name: "Neurovascular examination",
            priority: "Urgent",
            reason: "Document distal perfusion, sensation, and motor function."
          }
        ]
      },
      safety: {
        approved: true,
        flags: [],
        confidenceAdjusted: false,
        notes:
          "Report remains assistive; urgent clinician confirmation and neurovascular assessment are required."
      }
    }
  },

  blood: {
    id: "blood-fixed-demo",
    riskLevel: "Elevated",
    confidence: 88,
    findings: [
      "Leukocytosis with elevated CRP and ESR suggests active inflammation or infection.",
      "Creatinine is elevated, supporting possible renal stress in the submitted context.",
      "ALT, AST, and bilirubin are elevated with low albumin, suggesting hepatic stress."
    ],
    predictableDiseases: [
      "Acute inflammatory or infectious process",
      "Renal stress or acute kidney injury risk",
      "Hepatic injury pattern requiring clinician review"
    ],
    predictableTests: [
      "Repeat CBC with differential",
      "Renal function panel and urinalysis",
      "Liver function repeat with abdominal ultrasound if clinically indicated"
    ],
    narrative:
      "The fixed blood report demo shows a clinically significant inflammatory pattern with leukocytosis, high CRP, high ESR, renal stress markers, and liver enzyme abnormalities. The pattern should be interpreted alongside fever, flank discomfort, medication history, hydration status, and physical examination. The suggested next step is prompt clinician review with repeat labs and targeted infection or organ-stress evaluation.",
    sourceEvidence:
      "Fixed demo report generated when the live AI pipeline is unavailable or reaches retry limits.",
    values: [
      {
        key: "wbc",
        label: "WBC",
        category: "Complete Blood Count",
        value: 16.8,
        unit: "x10^9/L",
        status: "High",
        range: "4.0-11.0",
        meaning: "Elevated white blood cells may indicate infection, inflammation, stress, or other causes."
      },
      {
        key: "esr",
        label: "ESR",
        category: "Complete Blood Count",
        value: 48,
        unit: "mm/hr",
        status: "High",
        range: "0-20",
        meaning: "Elevated ESR supports an inflammatory process but is nonspecific."
      },
      {
        key: "crp",
        label: "CRP",
        category: "Endocrine & Inflammation",
        value: 42.5,
        unit: "mg/L",
        status: "High",
        range: "0-3.0",
        meaning: "Marked CRP elevation supports active inflammation or infection."
      },
      {
        key: "creatinine",
        label: "Creatinine",
        category: "Metabolic Panel",
        value: 2.3,
        unit: "mg/dL",
        status: "High",
        range: "0.7-1.3",
        meaning: "Elevated creatinine may reflect renal impairment or acute kidney stress."
      },
      {
        key: "alt",
        label: "ALT",
        category: "Liver Function",
        value: 195,
        unit: "U/L",
        status: "High",
        range: "7-56",
        meaning: "ALT elevation suggests hepatocellular injury or liver stress."
      },
      {
        key: "ast",
        label: "AST",
        category: "Liver Function",
        value: 160,
        unit: "U/L",
        status: "High",
        range: "10-40",
        meaning: "AST elevation can occur with liver, muscle, or systemic injury patterns."
      },
      {
        key: "albumin",
        label: "Albumin",
        category: "Metabolic Panel",
        value: 3.0,
        unit: "g/dL",
        status: "Low",
        range: "3.5-5.0",
        meaning: "Low albumin may occur with inflammation, liver disease, kidney loss, or poor nutrition."
      }
    ],
    shortReports: {
      triage: "Elevated urgency: inflammatory markers and organ stress markers require clinician review.",
      extract: "Extracted high WBC, ESR, CRP, creatinine, ALT, AST, and low albumin.",
      diagnose: "Primary considerations: infection or inflammation with renal and hepatic stress.",
      tests: "Recommended repeat CBC, renal panel, urinalysis, LFT follow-up, and targeted cultures if febrile.",
      safety: "Safety check passed: no treatment decision is made without physician review.",
      synthesize: "Synthesized final blood report analysis for the fixed demo case."
    },
    pipeline: {
      triage: {
        urgency: "Elevated",
        caseType: "Blood Report Analysis",
        summary:
          "Inflammatory markers and renal/hepatic stress markers are abnormal and need prompt clinical correlation."
      },
      extracted: {
        facts: [
          "WBC 16.8 x10^9/L.",
          "CRP 42.5 mg/L and ESR 48 mm/hr.",
          "Creatinine 2.3 mg/dL.",
          "ALT 195 U/L and AST 160 U/L."
        ],
        abnormalities: [
          "Leukocytosis.",
          "Marked inflammatory marker elevation.",
          "Renal stress marker elevation.",
          "Hepatic enzyme elevation with low albumin."
        ],
        patientProfile:
          "Adult male with fever, fatigue, flank discomfort, and abnormal inflammatory and organ function markers."
      },
      diagnoses: {
        diagnoses: [
          {
            name: "Acute inflammatory or infectious process",
            confidence: 88,
            rationale:
              "Leukocytosis with high CRP and ESR supports active inflammation or infection."
          },
          {
            name: "Renal stress or acute kidney injury risk",
            confidence: 76,
            rationale:
              "Creatinine is elevated in the context of reduced urinary output and flank discomfort."
          },
          {
            name: "Hepatic stress pattern",
            confidence: 72,
            rationale:
              "ALT, AST, bilirubin, and albumin abnormalities require clinical correlation."
          }
        ]
      },
      tests: {
        tests: [
          {
            name: "Repeat CBC with differential",
            priority: "Soon",
            reason: "Confirm leukocytosis pattern and evaluate neutrophil predominance."
          },
          {
            name: "Renal function panel and urinalysis",
            priority: "Soon",
            reason: "Evaluate creatinine elevation, urine findings, and hydration or renal injury markers."
          },
          {
            name: "Blood and urine cultures if febrile",
            priority: "Soon",
            reason: "Identify possible infectious source before targeted therapy."
          },
          {
            name: "Repeat liver function testing",
            priority: "Routine",
            reason: "Trend ALT, AST, bilirubin, and albumin with clinician oversight."
          }
        ]
      },
      safety: {
        approved: true,
        flags: [],
        confidenceAdjusted: false,
        notes:
          "Abnormal labs are clinically significant but nonspecific; clinician assessment determines diagnosis and treatment."
      }
    }
  },

  oncology: {
    id: "oncology-fixed-demo",
    riskLevel: "Critical",
    confidence: 92,
    findings: [
      "Suspicious breast lesion pattern described with irregular margins and architectural distortion.",
      "Associated microcalcification pattern is concerning and requires tissue diagnosis.",
      "Clinical notes describe a persistent palpable nodule in the upper outer quadrant."
    ],
    predictableDiseases: [
      "Suspicious breast neoplasm requiring biopsy",
      "Complex cyst or fibroadenoma as alternate consideration",
      "Inflammatory or benign breast lesion to be excluded clinically"
    ],
    predictableTests: [
      "Urgent diagnostic mammogram and targeted ultrasound",
      "Ultrasound-guided core needle biopsy",
      "Breast surgery or oncology referral after imaging review"
    ],
    narrative:
      "The fixed oncology demo report describes a high-risk breast screening scenario with a persistent palpable nodule and suspicious imaging descriptors. Because malignancy cannot be confirmed without tissue diagnosis, the report recommends urgent diagnostic breast imaging, targeted ultrasound, and core needle biopsy as clinically indicated. Findings should be reviewed through a breast specialist or oncology pathway.",
    sourceEvidence:
      "Fixed demo report generated when the live AI pipeline is unavailable or reaches retry limits.",
    shortReports: {
      vision: "OpenRouter Gemma Vision prepared a conservative suspicious breast-screening image summary.",
      triage: "Critical urgency: persistent breast lump with suspicious imaging descriptors.",
      extract: "Extracted palpable nodule, localized pain, irregular lesion pattern, and microcalcifications.",
      diagnose: "Primary consideration: suspicious breast neoplasm requiring biopsy confirmation.",
      tests: "Recommended diagnostic mammogram, targeted ultrasound, and core needle biopsy.",
      safety: "Safety review flagged urgent biopsy confirmation; no definitive cancer diagnosis is made by AI.",
      synthesize: "Synthesized final oncology risk assessment for the fixed demo case."
    },
    pipeline: {
      vision: {
        modality: "Mammogram",
        anatomy: "Right breast, upper outer quadrant",
        imageQuality: "Acceptable",
        findings: [
          {
            location: "Upper outer quadrant",
            description: "Irregular lesion pattern with spiculated margins.",
            severity: "Severe",
            confidence: 90
          },
          {
            location: "Lesion region",
            description: "Clustered microcalcification pattern associated with the suspicious area.",
            severity: "Moderate",
            confidence: 84
          },
          {
            location: "Adjacent tissue",
            description: "Architectural distortion around the lesion region.",
            severity: "Moderate",
            confidence: 82
          }
        ],
        overallImpression:
          "Suspicious breast imaging pattern requiring diagnostic workup and tissue confirmation.",
        urgentConcerns: ["Fast-track breast imaging review and biopsy planning are recommended."]
      },
      triage: {
        urgency: "Critical",
        caseType: "Oncology Screening",
        summary:
          "Persistent palpable breast nodule with suspicious descriptors requires urgent diagnostic workup."
      },
      extracted: {
        facts: [
          "48-year-old female.",
          "Palpable mildly tender right breast nodule for 3 weeks.",
          "Suspicious imaging descriptors include irregular margins and microcalcifications."
        ],
        abnormalities: [
          "Persistent palpable breast nodule.",
          "Irregular lesion descriptors.",
          "Architectural distortion and microcalcifications."
        ],
        patientProfile:
          "Adult female with persistent breast lump requiring diagnostic oncology pathway evaluation."
      },
      diagnoses: {
        diagnoses: [
          {
            name: "Suspicious breast neoplasm requiring biopsy",
            confidence: 92,
            rationale:
              "Persistent palpable lesion plus suspicious imaging descriptors requires tissue confirmation."
          },
          {
            name: "Complex cyst or fibroadenoma",
            confidence: 35,
            rationale:
              "Benign breast lesions can present as palpable nodules but do not exclude malignancy."
          }
        ]
      },
      tests: {
        tests: [
          {
            name: "Diagnostic mammogram with targeted ultrasound",
            priority: "Urgent",
            reason: "Characterize the palpable lesion and guide biopsy planning."
          },
          {
            name: "Ultrasound-guided core needle biopsy",
            priority: "Urgent",
            reason: "Histopathology is required before confirming malignancy."
          },
          {
            name: "Breast surgery or oncology referral",
            priority: "Soon",
            reason: "Coordinate biopsy results, staging decisions, and treatment planning if needed."
          }
        ]
      },
      safety: {
        approved: false,
        flags: [
          "AI cannot diagnose cancer definitively; biopsy and specialist review are required."
        ],
        confidenceAdjusted: true,
        notes:
          "High suspicion is presented as a risk assessment only, with urgent tissue confirmation recommended."
      }
    }
  }
};

function cloneReport(report) {
  return JSON.parse(JSON.stringify(report));
}

export function buildMockClinicalReport(tabId, moduleLabel, context = {}, options = {}) {
  const mockData = MOCK_REPORTS[tabId];
  if (!mockData) return null;

  const analysis = cloneReport(mockData);
  if (options.image) {
    analysis.image = options.image;
  }
  analysis.modelStatus = "Fixed Demo Fallback";
  analysis.modelName = analysis.pipeline?.vision
    ? "BioScan 7-Agent Fixed Demo (OpenRouter Gemma Vision + Llama agents)"
    : "BioScan 6-Agent Fixed Demo (Llama agents)";
  analysis.fallbackReason =
    options.reason || "Live AI pipeline unavailable; using fixed judging demo report.";
  analysis.isMockFallback = true;

  return {
    id: analysis.id || `${tabId}-fixed-demo`,
    module: moduleLabel,
    context,
    analysis,
    disclaimer: DISCLAIMER,
    doctorReview: { status: "Pending Doctor Review" }
  };
}

export function buildMockAgentStates(tabId) {
  const mockData = MOCK_REPORTS[tabId];
  if (!mockData) return {};

  const agentIds = mockData.pipeline?.vision
    ? ["vision", "triage", "extract", "diagnose", "tests", "safety", "synthesize"]
    : ["triage", "extract", "diagnose", "tests", "safety", "synthesize"];

  return agentIds.reduce((agents, id) => {
    const pipelineKey = id === "extract" ? "extracted" : id;
    agents[id] = {
      id,
      status: "done",
      output: id === "synthesize" ? mockData : mockData.pipeline?.[pipelineKey],
      fallbackSummary: mockData.shortReports?.[id] || "Fixed demo fallback completed."
    };
    return agents;
  }, {});
}
