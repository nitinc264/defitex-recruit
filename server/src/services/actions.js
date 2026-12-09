// Safe AI actions. The LLM can only call proposeStageChange(), which writes a
// PendingAction record. Candidate data changes ONLY inside confirmAction(), which
// runs after an explicit user click and re-checks everything on the server.
const mongoose = require('mongoose');
const { Candidate, PendingAction, STAGES } = require('../models');

const TTL_MS = 10 * 60 * 1000;

class ActionError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

const present = (a) => ({
  id: String(a._id),
  candidateId: String(a.candidate),
  candidateName: a.candidateName,
  from: a.from,
  to: a.to,
  status: a.status,
  expiresAt: a.expiresAt,
});

function assertRecruiter(user) {
  if (user.role !== 'recruiter') throw new ActionError(403, 'Only recruiters can change hiring stages.');
}

async function proposeStageChange({ user, candidateId, newStage }) {
  assertRecruiter(user);
  if (!mongoose.isValidObjectId(candidateId)) throw new ActionError(400, 'Invalid candidate id.');
  if (!STAGES.includes(newStage)) throw new ActionError(400, `Stage must be one of: ${STAGES.join(', ')}.`);
  const candidate = await Candidate.findById(candidateId);
  if (!candidate) throw new ActionError(404, 'Candidate not found.');
  if (candidate.stage === newStage) throw new ActionError(400, `${candidate.name} is already in "${newStage}".`);

  // Re-use an identical live proposal instead of creating a duplicate.
  const existing = await PendingAction.findOne({
    candidate: candidate._id, to: newStage, proposedBy: user.id, status: 'pending', expiresAt: { $gt: new Date() },
    candidateVersion: candidate.version,
  });
  if (existing) return present(existing);

  const action = await PendingAction.create({
    candidate: candidate._id,
    candidateName: candidate.name,
    from: candidate.stage,
    to: newStage,
    candidateVersion: candidate.version,
    proposedBy: user.id,
    expiresAt: new Date(Date.now() + TTL_MS),
  });
  return present(action);
}

async function confirmAction({ user, actionId }) {
  assertRecruiter(user); // server-side permission check, independent of the UI
  if (!mongoose.isValidObjectId(actionId)) throw new ActionError(400, 'Invalid action id.');
  const action = await PendingAction.findById(actionId);
  if (!action) throw new ActionError(404, 'Action not found.');
  if (action.proposedBy !== user.id) throw new ActionError(403, 'You can only confirm actions you requested.');

  // Atomic claim: only ONE request can move pending -> processing, so a double click
  // or replayed request cannot apply the change twice.
  const claimed = await PendingAction.findOneAndUpdate(
    { _id: actionId, status: 'pending', expiresAt: { $gt: new Date() } },
    { $set: { status: 'processing' } },
    { returnDocument: 'after' }
  );
  if (!claimed) {
    const now = await PendingAction.findById(actionId);
    if (now.status === 'pending') {
      await PendingAction.updateOne({ _id: actionId, status: 'pending' }, { $set: { status: 'expired' } });
      throw new ActionError(410, 'This proposal expired. Ask the assistant again.');
    }
    const msg = {
      confirmed: 'This change was already confirmed.',
      cancelled: 'This change was cancelled.',
      stale: 'This proposal is out of date. Ask the assistant again.',
      expired: 'This proposal expired. Ask the assistant again.',
      processing: 'This change is already being applied.',
    }[now.status];
    throw new ActionError(409, msg);
  }

  try {
    // Apply only if the candidate is unchanged since the proposal (version + stage).
    const updated = await Candidate.findOneAndUpdate(
      { _id: claimed.candidate, version: claimed.candidateVersion, stage: claimed.from },
      { $set: { stage: claimed.to }, $inc: { version: 1 } },
      { returnDocument: 'after' }
    );
    if (!updated) {
      await PendingAction.updateOne({ _id: actionId }, { $set: { status: 'stale' } });
      const current = await Candidate.findById(claimed.candidate);
      throw new ActionError(
        409,
        current
          ? `${current.name} changed since this was proposed (now "${current.stage}"). Nothing was updated.`
          : 'That candidate no longer exists. Nothing was updated.'
      );
    }
    await PendingAction.updateOne({ _id: actionId }, { $set: { status: 'confirmed' } });
    return { action: present({ ...claimed.toObject(), status: 'confirmed' }), candidate: updated };
  } catch (e) {
    if (!(e instanceof ActionError)) await PendingAction.updateOne({ _id: actionId, status: 'processing' }, { $set: { status: 'pending' } });
    throw e;
  }
}

async function cancelAction({ user, actionId }) {
  if (!mongoose.isValidObjectId(actionId)) throw new ActionError(400, 'Invalid action id.');
  const res = await PendingAction.findOneAndUpdate(
    { _id: actionId, proposedBy: user.id, status: 'pending' },
    { $set: { status: 'cancelled' } },
    { returnDocument: 'after' }
  );
  if (!res) throw new ActionError(409, 'Nothing to cancel: not yours, or already resolved.');
  return present(res);
}

module.exports = { proposeStageChange, confirmAction, cancelAction, ActionError, STAGES };
