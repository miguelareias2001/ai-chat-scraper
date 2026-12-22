import axios from 'axios';

// Usage: node tests/concurrency-test.js [chatgpt|gemini|grok]
const PROVIDER = process.argv[2] ?? 'chatgpt';
const API_URL = `http://localhost:${process.env.PORT ?? 3000}/api/v1/scrape/${PROVIDER}`;

// Send 3 requests concurrently
const PROMPTS = [
  'What is 2+2?',
  'What is the capital of France?',
  'Who wrote Romeo and Juliet?'
];

async function testConcurrency() {
  console.log('Testing concurrency: sending 3 requests simultaneously...');
  console.log('='.repeat(70));

  const startTime = Date.now();

  // Send all requests at the same time
  const promises = PROMPTS.map((prompt, i) =>
    axios.post(API_URL, { prompts: [prompt] }, { timeout: 300000 })
      .then(response => ({ success: true, index: i, prompt, data: response.data }))
      .catch(error => ({ success: false, index: i, prompt, error: error.response?.data?.results?.[0]?.error ?? error.message }))
  );

  const results = await Promise.all(promises);
  const duration = Date.now() - startTime;

  console.log(`\nCompleted in ${(duration / 1000).toFixed(2)}s`);
  console.log('='.repeat(70));
  console.log('Results:');

  results.forEach((result, i) => {
    const status = result.success ? '✓' : '✗';
    const text = result.success ? result.data.results?.[0]?.text?.substring(0, 60) : result.error;
    console.log(`[${i + 1}] ${status} "${result.prompt}"`);
    if (result.success) {
      console.log(`    Response: "${text}..."`);
    } else {
      console.log(`    Error: ${text}`);
    }
  });

  const succeeded = results.filter(r => r.success).length;
  console.log(`\nSuccess: ${succeeded}/3`);
  console.log(`\nIf concurrency works, 3 requests should complete in roughly the same time as 1 request (~30s total)`);
  console.log(`If sequential, 3 requests would take ~90s total`);
}

testConcurrency().catch(console.error);
