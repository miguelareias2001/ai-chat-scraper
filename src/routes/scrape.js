import express from 'express';
import Joi from 'joi';
import { providers } from '../providers/index.js';
import { logger } from '../utils/logger.js';

const scrapeSchema = Joi.object({
  prompts: Joi.array().items(
    Joi.string().max(10000).pattern(/\S/, 'non-blank')
  ).min(1).required()
});

const SUPPORTED_PROVIDERS = Object.keys(providers);

/**
 * @param {Function} scrapePrompts - (provider, prompts) => one result per prompt, in order
 */
export function createScrapeRouter(scrapePrompts) {
  const router = express.Router();

  router.post('/:provider', async (req, res, next) => {
    try {
      const { provider } = req.params;

      if (!SUPPORTED_PROVIDERS.includes(provider)) {
        return res.status(400).json({
          success: false,
          error: `Unsupported provider: '${provider}'. Supported providers: ${SUPPORTED_PROVIDERS.join(', ')}`
        });
      }

      const { error, value } = scrapeSchema.validate(req.body);
      if (error) {
        return res.status(400).json({
          success: false,
          error: error.details[0].message
        });
      }

      const { prompts } = value;

      logger.info(`Processing ${prompts.length} prompt(s) for provider '${provider}'`);

      const results = await scrapePrompts(provider, prompts);
      const succeeded = results.filter(r => r.success).length;
      const failed = results.length - succeeded;

      logger.info(`Processed ${results.length} prompt(s) for provider '${provider}': ${succeeded} answered, ${failed} failed`);

      // One failed prompt must not cost the client the answers to the others
      const summary = { count: results.length, succeeded, failed, results };
      if (succeeded === 0) {
        return res.status(502).json({
          success: false,
          error: `None of the ${results.length} prompt(s) got an answer`,
          ...summary
        });
      }

      res.json({ success: true, ...summary });

    } catch (error) {
      next(error);
    }
  });

  return router;
}
