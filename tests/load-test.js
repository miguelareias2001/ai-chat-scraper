import axios from 'axios';
import fs from 'fs';

// Usage: node tests/load-test.js [chatgpt|gemini|grok]
const PROVIDER = process.argv[2] ?? 'chatgpt';
const API_URL = `http://localhost:${process.env.PORT ?? 3000}/api/v1/scrape/${PROVIDER}`;

const CONFIG = {
  totalPrompts: 1000,
  batchSize: 10,  // Send 10 prompts per API request
  delayBetweenBatches: 1000,  // 1 second between batch requests
};

// 10 sample prompts to rotate through
const PROMPTS = [
  'What is the capital of France?',
  'Who wrote Romeo and Juliet?',
  'What is the speed of light?',
  'Explain photosynthesis',
  'Who was the first person on the moon?',
  'What is the largest ocean?',
  'Who painted the Mona Lisa?',
  'What is the currency of Japan?',
  'What is 2+2?',
  'Explain quantum computing'
];

const metrics = {
  totalPrompts: 0,
  succeeded: 0,
  failed: 0,
  startTime: null,
  endTime: null,
  requestDurations: [],
  errors: {}
};

/**
 * Scrape a batch of prompts
 * @param {string[]} prompts - Array of prompts to send in one request
 * @param {number} batchNumber - Batch index for file naming
 * @returns {Promise<Object>} Batch results
 */
async function scrapeBatch(prompts, batchNumber) {
  const startTime = Date.now();
  try {
    const response = await axios.post(API_URL, { prompts }, { timeout: 600000 });
    const duration = Date.now() - startTime;

    // Save each response to individual files for inspection
    fs.mkdirSync('storage', { recursive: true });
    response.data.results.forEach((result, i) => {
      const globalIndex = batchNumber * CONFIG.batchSize + i;
      const filename = `storage/response-${String(globalIndex).padStart(4, '0')}.json`;
      fs.writeFileSync(filename, JSON.stringify(result, null, 2));
    });

    return {
      success: true,
      results: response.data.results,
      count: response.data.results.length,
      succeeded: response.data.succeeded,
      failed: response.data.failed,
      duration
    };
  } catch (error) {
    const duration = Date.now() - startTime;
    return {
      success: false,
      error: error.message,
      duration,
      results: [],
      count: 0
    };
  }
}

/**
 * Process a batch of prompts (sends all prompts in one API request)
 */
async function processBatch(batchNumber, prompts) {
  const startTime = Date.now();

  // Send all prompts in a single API request
  const batchResult = await scrapeBatch(prompts, batchNumber);

  const duration = Date.now() - startTime;
  return batchResult;
}

/**
 * Print progress update
 */
function printProgress(batchNum, totalBatches, result, progress) {
  const avgDuration = result.count > 0 ? result.duration / result.count : 0;
  console.log(`[Batch ${batchNum}/${totalBatches}] ${result.count} prompts | ${(avgDuration / 1000).toFixed(1)}s avg | Progress: ${progress}/${CONFIG.totalPrompts}`);
}

/**
 * Print final report
 */
function printFinalReport() {
  const totalDuration = metrics.endTime - metrics.startTime;
  const durationSec = (totalDuration / 1000).toFixed(2);
  const durationMin = (totalDuration / 60000).toFixed(2);

  const successRate = metrics.totalPrompts > 0
    ? ((metrics.succeeded / metrics.totalPrompts) * 100).toFixed(2)
    : '0.00';

  const avgRequestDuration = metrics.requestDurations.length > 0
    ? Math.round(metrics.requestDurations.reduce((a, b) => a + b, 0) / metrics.requestDurations.length)
    : 0;

  const throughput = metrics.totalPrompts > 0
    ? (metrics.totalPrompts / (totalDuration / 1000)).toFixed(2)
    : '0.00';

  console.log('\n' + '='.repeat(70));
  console.log('LOAD TEST RESULTS');
  console.log('='.repeat(70));
  console.log(`\nTotal Requests:     ${metrics.totalPrompts}`);
  console.log(`Succeeded:          ${metrics.succeeded} (${successRate}%)`);
  console.log(`Failed:             ${metrics.failed}`);
  console.log(`\nTotal Duration:     ${durationSec}s (${durationMin}m)`);
  console.log(`Avg Request Duration: ${avgRequestDuration}ms`);
  console.log(`Throughput:         ${throughput} requests/sec`);

  if (Object.keys(metrics.errors).length > 0) {
    console.log('\nErrors:');
    Object.entries(metrics.errors).forEach(([error, count]) => {
      console.log(`  ${count}: ${error}`);
    });
  }

  console.log('\n' + '='.repeat(70));
}

/**
 * Run the load test
 */
async function runLoadTest() {
  console.log('='.repeat(70));
  console.log(`${PROVIDER.toUpperCase()} LOAD TEST - ${CONFIG.totalPrompts} PROMPTS`);
  console.log('='.repeat(70));
  console.log(`Configuration:`);
  console.log(`  Total Prompts: ${CONFIG.totalPrompts}`);
  console.log(`  Batch Size: ${CONFIG.batchSize} prompts per request`);
  console.log(`  Total Batches: ${Math.ceil(CONFIG.totalPrompts / CONFIG.batchSize)}`);
  console.log(`  Estimated Time: ~5-10 minutes`);
  console.log('='.repeat(70) + '\n');

  metrics.startTime = Date.now();

  const totalBatches = Math.ceil(CONFIG.totalPrompts / CONFIG.batchSize);

  for (let i = 0; i < totalBatches; i++) {
    // Generate batch of prompts (rotate through the 10 sample prompts)
    const batchPrompts = [];
    for (let j = 0; j < CONFIG.batchSize; j++) {
      const promptIndex = (i * CONFIG.batchSize + j) % PROMPTS.length;
      batchPrompts.push(PROMPTS[promptIndex]);
    }

    const batchResult = await processBatch(i, batchPrompts);

    // Update metrics
    if (batchResult.success) {
      metrics.succeeded += batchResult.succeeded;
      metrics.failed += batchResult.failed;
      metrics.totalPrompts += batchResult.count;
      // Add duration for each prompt in the batch
      for (let k = 0; k < batchResult.count; k++) {
        metrics.requestDurations.push(batchResult.duration / batchResult.count);
      }
    } else {
      metrics.failed += CONFIG.batchSize; // Assume all failed if request failed
      metrics.totalPrompts += CONFIG.batchSize;
      metrics.requestDurations.push(batchResult.duration);
      const error = batchResult.error || 'unknown';
      metrics.errors[error] = (metrics.errors[error] || 0) + 1;
    }

    printProgress(i + 1, totalBatches, batchResult, metrics.totalPrompts);

    // Delay between batches (except last)
    if (i < totalBatches - 1 && metrics.totalPrompts < CONFIG.totalPrompts) {
      await new Promise(r => setTimeout(r, CONFIG.delayBetweenBatches));
    }
  }

  metrics.endTime = Date.now();
  printFinalReport();
}

// Run the test
runLoadTest().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
