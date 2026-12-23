import { ALLOWED_GEMINI_MODELS } from '../config/ai'
import { tagDescription } from '../processors/post/tag'
import { createTimeoutController } from '../utils/fetchTimeout'
import { isAbortError } from '../utils/error'

const PROMPT = {
  ROLE: 'Role: You are an expert Functional Medicine Practitioner and Hematologist.',
  OBJECTIVE:
    'Objective: Analyze ONLY the <primary_target> data to provide an optimization plan. The <background_context> data is for silent cross-reference only.',
  CONTEXT:
    'Context: I am providing a list of Primary Biomarkers (Current and Previous values) and Contextual Biomarkers (correlated data for reference).',
  TASK: 'Task: Analyze the data and generate a report using the structure defined below',
  RULES: `### RULES OF ENGAGEMENT ###
  1. Scope Restriction: The "Biomarker Breakdown" section of your report must ONLY contain items listed under <primary_target>.
  2. Exclusion Rule: You are strictly forbidden from listing items from <background_context> in the "Biomarker Breakdown" section.
  3. Usage of Reference: You may only mention items from <background_context> in the "Root Cause Analysis" section, and only if they explain why a Primary Target is abnormal.`,
  REPORT_STRUCTURE: `### ### REPORT STRUCTURE ### ###
## 1. Executive Summary:
**Rule:** Provide a 2-sentence overview focusing strictly on the trend of the **<primary_target>** biomarkers.

# 2. Biomarker Breakdown:
**Strict Constraint:** List ONLY biomarkers found in the <primary_target> tag. If a marker is in <background_context>, it is FORBIDDEN to list it here.
* **Optimal:** (List qualifying Primary items)
* **Needs Attention:** (List qualifying Primary items)

# 3. Root Cause Analysis:
**Instruction:** Explain the clinical significance of the <primary_target> trends. 
**Synthesis:** At this stage, incorporate data from <background_context> to explain the "Why." (e.g., "The decline in Albumin is correlated with the Total Protein level of 68.80 g/L, suggesting...")

# 4. Optimization Action Plan:
* **Lifestyle & Dietary:** Specific interventions to improve <primary_target> values.
* **Targeted Supplementation:** Evidence-based compounds for the specific pathways identified.
* **Next-Step Diagnostics:** Which specific markers would further clarify the <primary_target> status?`,

  CONSTRAINS: `Constraints:
- **NO BOILERPLATE:** Exclude all medical disclaimers, "consult a doctor" phrases, or general health advice.
- **CLINICAL TONE:** Use professional, direct, and data-driven language.
- **FILTERING:** If it isn't a Primary Target, it does not get a dedicated bullet point in Section 2.`,
} as const

const escapeXmlDelimiter = (value: string): string =>
  value.replace(/<(\/?)(primary_target|background_context)(?=$|[\s/>])/gi, '&lt;$1$2')

interface InteractionStep {
  type?: unknown
  content?: unknown
}

/**
 * Extracts the analysis text and error details from an Interactions API response.
 * Only `model_output` steps carry the answer; `thought` and tool-call steps (e.g. google_search)
 * are skipped. Text from all `model_output` steps is joined because search grounding can
 * interleave several of them.
 */
const parseInteraction = (
  data: unknown,
): { text?: string; errorMessage?: string; status?: string } => {
  const record = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {}
  const steps = Array.isArray(record.steps) ? (record.steps as InteractionStep[]) : []
  const texts: string[] = []
  for (const step of steps) {
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue
    for (const block of step.content as Array<{
      type?: unknown
      text?: unknown
    }>) {
      if (block?.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
        texts.push(block.text)
      }
    }
  }

  const messageOf = (value: unknown): string | undefined => {
    const message =
      typeof value === 'object' && value !== null ? (value as { message?: unknown }).message : null
    return typeof message === 'string' && message ? message : undefined
  }
  const errors = Array.isArray(record.errors) ? record.errors : []
  return {
    text: texts.length > 0 ? texts.join('\n') : undefined,
    errorMessage: messageOf(record.error) ?? messageOf(errors[0]),
    status: typeof record.status === 'string' ? record.status : undefined,
  }
}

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
    tag && Object.hasOwn(tagDescription, tag)
      ? ` (the analysis is in context of ${tagDescription[tag]})`
      : ''

  let content = `${PROMPT.ROLE}
${PROMPT.OBJECTIVE}
${PROMPT.CONTEXT}
${PROMPT.TASK}${tagText}.

${PROMPT.RULES}

### DATA INPUT ###
<primary_target> (ONLY analyze these values in the "Biomarker Breakdown" section):
  - Current: ${escapeXmlDelimiter(pairs.join(','))}`

  if (prevPairs.length) {
    content = `${content}
  - ${escapeXmlDelimiter(prevLabel)}: ${escapeXmlDelimiter(prevPairs.join(','))}`
  }

  content += '\n</primary_target>'
  if (relatedContext) {
    content = `${content}
<background_context>(READ ONLY. Do NOT list these in the "Biomarker Breakdown". Use these ONLY to explain *why* the Primary Target is changing.): ${escapeXmlDelimiter(relatedContext)}</background_context>`
  }
  content = `${content}

---

${PROMPT.REPORT_STRUCTURE}

---

${PROMPT.CONSTRAINS}`
  const timeout = createTimeoutController(signal, 60_000)

  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      signal: timeout.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        model: trimmedModel,
        input: content,
        // Health data must stay client-side: do not persist the interaction on Google's servers.
        store: false,
        generation_config: { thinking_level: 'high' },
        tools: [{ type: 'google_search' }],
      }),
    })
    let data: unknown
    try {
      data = await response.json()
    } catch (jsonErr) {
      if (isAbortError(jsonErr)) {
        throw jsonErr
      }
      if (response.ok) {
        throw new Error('Gemini API returned an invalid JSON response.')
      }
      throw new Error(`Gemini API request failed (${response.status} ${response.statusText})`)
    }

    const { text, errorMessage, status } = parseInteraction(data)
    if (response.ok && text) {
      return text
    }
    throw new Error(
      errorMessage ||
        (!response.ok
          ? `Gemini API request failed (${response.status} ${response.statusText})`
          : status
            ? `No analysis returned by Gemini API (${status})`
            : 'No analysis returned by Gemini API'),
    )
  } catch (err) {
    if (isAbortError(err) && timeout.isTimedOut()) {
      throw new Error('Gemini API request timed out. Please try again.')
    }
    throw err
  } finally {
    timeout.cleanup()
  }
}
