const OPENAI_API_URL = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const DEFAULT_MAX_COMPLETION_TOKENS = 4096;
const DEFAULT_TIMEOUT_MS = 45000;

function extractOpenaiErrorMessage(status, rawBody) {
    let detail = '';

    if (rawBody) {
        try {
            const parsed = JSON.parse(rawBody);
            detail = parsed?.error?.message || parsed?.message || '';
        } catch {
            detail = String(rawBody).trim().slice(0, 200);
        }
    }

    if (status === 429) {
        return `HTTP 429 rate limit/quota exceeded${detail ? ` (${detail})` : ''}`;
    }

    if (status === 401 || status === 403) {
        return `HTTP ${status} authentication error${detail ? ` (${detail})` : ''}`;
    }

    if (status >= 500) {
        return `HTTP ${status} server error${detail ? ` (${detail})` : ''}`;
    }

    return `HTTP ${status}${detail ? `: ${detail}` : ''}`;
}

function buildOpenaiMessages({ systemPrompt, messages = [], prompt, imageBase64, imageMimeType = 'image/jpeg' }) {
    const requestMessages = [
        {
            role: 'system',
            content: systemPrompt || 'You are a helpful assistant.',
        },
    ];

    if (Array.isArray(messages)) {
        for (const msg of messages) {
            if (!msg || typeof msg !== 'object') continue;
            if ((msg.role !== 'user' && msg.role !== 'assistant') || typeof msg.content !== 'string' || !msg.content.trim()) continue;
            requestMessages.push({ role: msg.role, content: msg.content });
        }
    }

    if (imageBase64) {
        requestMessages.push({
            role: 'user',
            content: [
                { type: 'text', text: prompt || 'Help me with this screenshot.' },
                {
                    type: 'image_url',
                    image_url: {
                        url: `data:${imageMimeType};base64,${imageBase64}`,
                    },
                },
            ],
        });
    } else if (typeof prompt === 'string' && prompt.trim() !== '') {
        requestMessages.push({
            role: 'user',
            content: prompt.trim(),
        });
    }

    return requestMessages;
}

function supportsCustomTemperature(model) {
    return !/^(o\d|gpt-5)/i.test(model);
}

async function readOpenaiStream(response, onChunk) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    let fullText = '';
    let isFirst = true;
    let finishReason = null;

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        pending += decoder.decode(value, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop() || '';

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data: ')) continue;

            const data = line.slice(6).trim();
            if (!data || data === '[DONE]') continue;

            try {
                const json = JSON.parse(data);
                finishReason = json.choices?.[0]?.finish_reason || finishReason;
                const token = json.choices?.[0]?.delta?.content || '';
                if (!token) continue;

                fullText += token;
                if (typeof onChunk === 'function') {
                    onChunk(fullText, isFirst);
                    isFirst = false;
                }
            } catch {
                // Ignore malformed SSE keep-alive fragments
            }
        }
    }

    return { text: fullText.trim(), finishReason };
}

/**
 * Call OpenAI's Chat Completions REST API using built-in fetch.
 * Supports plain text prompts (with system/conversation context) and optional base64 images.
 * Never logs or returns API key values.
 */
async function sendOpenaiChatCompletion({
    apiKey,
    model = DEFAULT_OPENAI_MODEL,
    systemPrompt = '',
    messages = [],
    prompt = '',
    imageBase64 = null,
    imageMimeType = 'image/jpeg',
    stream = true,
    maxCompletionTokens = DEFAULT_MAX_COMPLETION_TOKENS,
    temperature = 0.7,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    onChunk = null,
    fetchImpl = fetch,
}) {
    const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (!trimmedKey) {
        return {
            success: false,
            skipped: true,
            provider: 'openai',
            model: (model && model.trim()) || DEFAULT_OPENAI_MODEL,
            error: 'OpenAI API key not configured',
        };
    }

    const modelToUse = typeof model === 'string' && model.trim() ? model.trim() : DEFAULT_OPENAI_MODEL;
    const requestMessages = buildOpenaiMessages({ systemPrompt, messages, prompt, imageBase64, imageMimeType });

    if (requestMessages.length <= 1) {
        return {
            success: false,
            provider: 'openai',
            model: modelToUse,
            error: 'No prompt or conversation messages provided',
        };
    }

    const requestBody = {
        model: modelToUse,
        messages: requestMessages,
        stream: Boolean(stream),
        max_completion_tokens: maxCompletionTokens,
    };

    if (supportsCustomTemperature(modelToUse)) {
        requestBody.temperature = temperature;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetchImpl(OPENAI_API_URL, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${trimmedKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
        });

        if (!response.ok) {
            const errorBody = await response.text().catch(() => '');
            const errorMessage = extractOpenaiErrorMessage(response.status, errorBody);
            return {
                success: false,
                provider: 'openai',
                model: modelToUse,
                status: response.status,
                error: errorMessage,
            };
        }

        if (stream && response.body) {
            const { text, finishReason } = await readOpenaiStream(response, onChunk);
            if (!text) {
                return {
                    success: false,
                    provider: 'openai',
                    model: modelToUse,
                    error: `OpenAI returned an empty response${finishReason ? ` (finish_reason: ${finishReason})` : ''}`,
                };
            }
            return {
                success: true,
                provider: 'openai',
                model: modelToUse,
                text,
            };
        }

        const json = await response.json();
        const text = (json?.choices?.[0]?.message?.content || '').trim();
        if (!text) {
            return {
                success: false,
                provider: 'openai',
                model: modelToUse,
                error: 'OpenAI returned an empty response',
            };
        }

        if (typeof onChunk === 'function') {
            onChunk(text, true);
        }

        return {
            success: true,
            provider: 'openai',
            model: modelToUse,
            text,
        };
    } catch (error) {
        const isAbort = error?.name === 'AbortError';
        return {
            success: false,
            provider: 'openai',
            model: modelToUse,
            error: isAbort ? `Request timed out after ${Math.round(timeoutMs / 1000)}s` : error?.message || String(error),
        };
    } finally {
        clearTimeout(timeoutId);
    }
}

module.exports = {
    OPENAI_API_URL,
    DEFAULT_OPENAI_MODEL,
    buildOpenaiMessages,
    extractOpenaiErrorMessage,
    sendOpenaiChatCompletion,
};
