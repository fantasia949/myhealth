import { tagDescription } from '../processors/post/tag'

const PROMPT = {
  ROLE: 'Role: You are an expert Functional Medicine Practitioner and Hematologist.',
  OBJECTIVE:
    'Objective: Analyze ONLY the <primary_target> data to provide an optimization plan. The <background_context> data is for silent cross-reference only.',
  CONTEXT:
    'Context: I am providing a list of Primary Biomarkers (Current and Previous values) and Contextual Biomarkers (correlated data for reference).',
  TASK: 'Task: Analyze the data and generate a report using the structure defined below',
  RULES: `### RULES OF ENGAGEMENT ###
  1. Scope Restriction: The "Biomarker Breakdown" section of your report must ONLY contain items listed under [PRIMARY TARGETS].
  2. Exclusion Rule: You are strictly forbidden from listing items from [REFERENCE CONTEXT] in the "Biomarker Breakdown" section.
  3. Usage of Reference: You may only mention items from the [REFERENCE CONTEXT] in the "Root Cause Analysis" section, and only if they explain why a Primary Target is abnormal.`,
  REPORT_STRUCTURE: `### ### REPORT STRUCTURE ### ###
## 1. Executive Summary:
**Rule:** Provide a 2-sentence overview focusing strictly on the trend of the **<PRIMARY_TARGET>** biomarkers.

# 2. Biomarker Breakdown:
**Strict Constraint:** List ONLY biomarkers found in the <PRIMARY_TARGET> tag. If a marker is in <BACKGROUND_CONTEXT>, it is FORBIDDEN to list it here.
* **Optimal:** (List qualifying Primary items)
* **Needs Attention:** (List qualifying Primary items)

# 3. Root Cause Analysis:
**Instruction:** Explain the clinical significance of the <PRIMARY_TARGET> trends. 
**Synthesis:** At this stage, incorporate data from <BACKGROUND_CONTEXT> to explain the "Why." (e.g., "The decline in Albumin is correlated with the Total Protein level of 68.80 g/L, suggesting...")

# 4. Optimization Action Plan:
* **Lifestyle & Dietary:** Specific interventions to improve <PRIMARY_TARGET> values.
* **Targeted Supplementation:** Evidence-based compounds for the specific pathways identified.
* **Next-Step Diagnostics:** Which specific markers would further clarify the <PRIMARY_TARGET> status?`,

  CONSTRAINS: `Constraints:
- **NO BOILERPLATE:** Exclude all medical disclaimers, "consult a doctor" phrases, or general health advice.
- **CLINICAL TONE:** Use professional, direct, and data-driven language.
- **FILTERING:** If it isn't a Primary Target, it does not get a dedicated bullet point in Section 2.`,
} as const

export const ALLOWED_GEMINI_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-pro-preview'])

export const askBioMarkers = async (
  pairs: string[],
  key: string | null,
  model: string,
  tag: string | null,
  prevPairs: string[],
  relatedContext?: string,
  prevLabel: string = 'Previous record',
  signal?: AbortSignal,
) => {
  const trimmedKey = key?.trim()
  if (!trimmedKey) {
    throw new Error('Missing Gemini key')
  }

  const trimmedModel = model?.trim()
  if (
    !trimmedModel ||
    !/^[a-zA-Z0-9._-]+$/.test(trimmedModel) ||
    trimmedModel.includes('..') ||
    !ALLOWED_GEMINI_MODELS.has(trimmedModel)
  ) {
    throw new Error(`Unsupported Gemini model: ${model}`)
  }

  const tagText =
    tag && tagDescription[tag] ? ` (the analysis is in context of ${tagDescription[tag]})` : ''

  let content = `${PROMPT.ROLE}
${PROMPT.OBJECTIVE}
${PROMPT.CONTEXT}
${PROMPT.TASK}${tagText}.

${PROMPT.RULES}

### DATA INPUT ###
<primary_target> (ONLY analyze these values in the "Biomarker Breakdown" section):
  - Current: ${pairs.join(',')}`

  if (prevPairs.length) {
    content = `${content}
  - ${prevLabel}: ${prevPairs.join(',')}`
  }

  content += '\n</primary_target>'
  if (relatedContext) {
    content = `${content}
<background_context>(READ ONLY. Do NOT list these in the "Biomarker Breakdown". Use these ONLY to explain *why* the Primary Target is changing.): ${relatedContext}</background_context>`
  }
  content = `${content}

---

${PROMPT.REPORT_STRUCTURE}

---

${PROMPT.CONSTRAINS}`
  const controller = new AbortController()
  let timedOut = false
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 60_000)

  const handleExternalAbort = () => {
    controller.abort()
  }
  if (signal?.aborted) {
    controller.abort()
  } else {
    signal?.addEventListener('abort', handleExternalAbort, { once: true })
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(trimmedModel)}:generateContent`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': trimmedKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: content,
                },
              ],
            },
          ],
          generationConfig: {
            thinkingConfig: { thinkingLevel: 'HIGH' },
          },
          tools: [{ googleSearch: {} }],
        }),
      },
    )
    let data: any
    try {
      data = await response.json()
    } catch (jsonErr) {
      if (jsonErr instanceof Error && jsonErr.name === 'AbortError') {
        throw jsonErr
      }
      throw new Error(`Gemini API request failed (${response.status} ${response.statusText})`)
    }

    const parts = Array.isArray(data?.candidates?.[0]?.content?.parts)
      ? (data.candidates[0].content.parts as Array<{ text?: unknown; thought?: boolean }>)
      : []
    const answerParts = parts.filter((part) => typeof part?.text === 'string' && !part.thought)
    const fallbackParts =
      answerParts.length > 0 ? answerParts : parts.filter((part) => typeof part?.text === 'string')
    const text =
      fallbackParts.length > 0
        ? fallbackParts.map((part) => part.text as string).join('\n')
        : undefined
    if (response.ok && typeof text === 'string' && text.length > 0) {
      return text
    }

    const errorMessage =
      data?.error?.message ||
      (!response.ok
        ? `Gemini API request failed (${response.status} ${response.statusText})`
        : 'No analysis returned by Gemini API')
    throw new Error(errorMessage)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timedOut) {
      throw new Error('Gemini API request timed out. Please try again.')
    }
    throw err
  } finally {
    globalThis.clearTimeout(timeoutId)
    signal?.removeEventListener('abort', handleExternalAbort)
  }
}
