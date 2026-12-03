import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getMe, removeLlmCredential, selectLlmProvider, upsertLlmCredential, updateSpeechSettings, removeSpeechCredential, deleteAccount } from '../controllers/me.js';

const router = Router();

router.use(requireAuth);
router.get('/', getMe);
router.post('/delete', deleteAccount);
router.put('/speech', updateSpeechSettings);
router.delete('/speech', removeSpeechCredential);
router.put('/llm', selectLlmProvider);
router.put('/llm/:provider', upsertLlmCredential);
router.delete('/llm/:provider', removeLlmCredential);

export default router;
