/**
 * Normalise Grok's internal modelResponse into this API's response shape
 *
 * @param {Object} modelResponse - The modelResponse object from Grok
 * @returns {Object} Normalised answer
 */
export function toApiResponse(modelResponse) {
  const { message, query, webSearchResults, model } = modelResponse;

  return {
    // Grok writes its answers in markdown, so both fields carry the same string
    text: message,
    markdown: message,

    sources: (webSearchResults ?? []).map((result, index) => ({
      position: index + 1,
      url: result.url || '',
      label: result.siteName || result.title || 'Unknown',
      description: result.description || result.preview || ''
    })),

    searchQueries: [query ?? []].flat().filter(Boolean),
    model: model || null
  };
}
