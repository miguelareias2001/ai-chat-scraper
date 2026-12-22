import axios from 'axios';

// Usage: node tests/smoke-test.js [chatgpt|gemini|grok]
const PROVIDER = process.argv[2] ?? 'chatgpt';
const API_URL = `http://localhost:${process.env.PORT ?? 3000}/api/v1/scrape/${PROVIDER}`;

// 10 diverse test prompts
const PROMPTS = [
  'What is 2+2?',
  'What is the capital of France?',
  'Who wrote Romeo and Juliet?',
  'What is the speed of light?',
  'Explain photosynthesis',
  'Who was the first person on the moon?',
  'What is the largest ocean?',
  'Who painted the Mona Lisa?',
  'What is the currency of Japan?',
  'What are the latest news in venezuela?'
];

/**
 * Run smoke test
 */
async function runSmokeTest() {
  console.log('='.repeat(70));
  console.log('SMOKE TEST - 10 REQUESTS');
  console.log('='.repeat(70));
  console.log(`API URL: ${API_URL}`);
  console.log(`Prompts: ${PROMPTS.length}`);
  console.log('='.repeat(70) + '\n');

  const startTime = Date.now();
  const results = [];
  let succeeded = 0;
  let failed = 0;

  try {
    console.log('Sending requests...');

    // Process each prompt individually
    for (let i = 0; i < PROMPTS.length; i++) {
      const prompt = PROMPTS[i];
      try {
        const response = await axios.post(API_URL, { prompts: [prompt] }, { timeout: 300000 });
        results.push({ success: true, data: response.data.results[0], index: i });
        succeeded++;
        console.log(`  [${i + 1}/${PROMPTS.length}] ✓ "${prompt.substring(0, 40)}..."`);
      } catch (error) {
        const reason = error.response?.data?.results?.[0]?.error ?? error.message;
        results.push({ success: false, error: reason, index: i });
        failed++;
        console.log(`  [${i + 1}/${PROMPTS.length}] ✗ "${prompt.substring(0, 40)}..." - ${reason}`);
      }
    }

    const duration = Date.now() - startTime;

    console.log(`\nCompleted in ${(duration / 1000).toFixed(2)}s\n`);
    console.log('='.repeat(70));
    console.log('RESULTS');
    console.log('='.repeat(70));
    console.log(`Total: ${PROMPTS.length}`);
    console.log(`Succeeded: ${succeeded}`);
    console.log(`Failed: ${failed}`);

    if (failed > 0) {
      console.log('\nFailed prompts:');
      results.forEach((result) => {
        if (!result.success) {
          console.log(`  [${result.index}] ${PROMPTS[result.index]}`);
          console.log(`      Error: ${result.error || 'Unknown'}`);
        }
      });
    }

    console.log('\nFull Results:');
    results.forEach((result) => {
      const status = result.success ? '✓' : '✗';
      const prompt = PROMPTS[result.index].substring(0, 50);
      if (result.success) {
        const text = result.data?.text || result.data?.markdown || '';
        const response = text ? text.substring(0, 60).replace(/\n/g, ' ') : 'No response';
        console.log(`  [${result.index}] ${status} "${prompt}..."`);
        console.log(`      Response: "${response}..."`);
      } else {
        console.log(`  [${result.index}] ${status} "${prompt}..."`);
        console.log(`      Error: ${result.error || 'Unknown'}`);
      }
    });

    console.log('\n' + '='.repeat(70));

  } catch (error) {
    console.error('\n❌ Smoke test failed!');
    console.error(`Error: ${error.message}`);
    if (error.response) {
      console.error(`Status: ${error.response.status}`);
      console.error(`Data:`, error.response.data);
    }
    process.exit(1);
  }
}

// Run the test
runSmokeTest();
