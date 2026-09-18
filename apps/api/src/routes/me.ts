import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getMe, removeLlmCredential, selectLlmProvider, upsertLlmCredential, updateSpeechSettings, removeSpeechCredential } from '../controllers/me.js';

import { updateBriefingSettings, testBriefingConnection } from '../controllers/briefings.js';

const router = Router();

router.use(requireAuth);
router.get('/', getMe);
router.put('/speech', updateSpeechSettings);
router.delete('/speech', removeSpeechCredential);
router.put('/briefings', updateBriefingSettings);
router.post('/llm/test', testBriefingConnection);
router.put('/llm', selectLlmProvider);
router.put('/llm/:provider', upsertLlmCredential);
router.delete('/llm/:provider', removeLlmCredential);

export default router;
