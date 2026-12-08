const router = require('express').Router();
const { confirmAction, cancelAction } = require('../services/actions');
const { requireRole } = require('../auth');

router.post('/:id/confirm', requireRole('recruiter'), async (req, res) => {
  const { action, candidate } = await confirmAction({ user: req.user, actionId: req.params.id });
  res.json({ action, candidate });
});

router.post('/:id/cancel', async (req, res) => {
  res.json({ action: await cancelAction({ user: req.user, actionId: req.params.id }) });
});

module.exports = router;
