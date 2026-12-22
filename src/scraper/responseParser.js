/**
 * Find Grok's modelResponse in the body of the conversation endpoint, which is
 * either one JSON document or a stream of them. The last one in a stream wins.
 *
 * @param {string} body - The response body
 * @returns {Object|null} The modelResponse, or null when the body has none
 */
export function parseModelResponse(body) {
  let modelResponse = null;
  for (const event of splitJsonObjects(body)) {
    modelResponse = event.result?.response?.modelResponse
      ?? event.response?.modelResponse
      ?? event.modelResponse
      ?? modelResponse;
  }
  return modelResponse;
}

/**
 * Split concatenated JSON objects, with or without separators between them.
 * Objects that are cut short or malformed are skipped.
 */
function splitJsonObjects(text) {
  const objects = [];
  let start = -1;
  let depth = 0;
  let inString = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (char === '\\') i++;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = depth > 0;
    } else if (char === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (char === '}' && depth > 0) {
      depth--;
      if (depth === 0) {
        try {
          objects.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          // Not valid JSON: skip it, the caller reports a body without an answer
        }
      }
    }
  }

  return objects;
}
