const mongoose = require('mongoose');
const { Schema } = mongoose;

const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];

const jobSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    department: { type: String, trim: true, default: '' },
    location: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    description: { type: String, default: '' },
    requiredSkills: { type: [String], default: [] },
  },
  { timestamps: true }
);

const candidateSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    skills: { type: [String], default: [] },
    experienceYears: { type: Number, min: 0, max: 50, default: null },
    noticePeriodDays: { type: Number, min: 0, max: 365, default: null },
    stage: { type: String, enum: STAGES, default: 'applied' },
    job: { type: Schema.Types.ObjectId, ref: 'Job', default: null },
    // Bumped on every update. Pending AI actions remember it, so a confirmation
    // made after the record changed is rejected as stale.
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

const documentSchema = new Schema(
  {
    filename: { type: String, required: true },
    chunkCount: Number,
    uploadedBy: String,
  },
  { timestamps: true }
);

const chunkSchema = new Schema({
  document: { type: Schema.Types.ObjectId, ref: 'PolicyDocument', required: true, index: true },
  filename: String,
  index: Number, // position inside the document, shown in citations
  text: { type: String, required: true },
});

const pendingActionSchema = new Schema(
  {
    type: { type: String, enum: ['stage_change'], default: 'stage_change' },
    candidate: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true },
    candidateName: String,
    from: { type: String, required: true },
    to: { type: String, required: true },
    candidateVersion: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'confirmed', 'cancelled', 'stale', 'expired'],
      default: 'pending',
    },
    proposedBy: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

module.exports = {
  STAGES,
  Job: mongoose.model('Job', jobSchema),
  Candidate: mongoose.model('Candidate', candidateSchema),
  PolicyDocument: mongoose.model('PolicyDocument', documentSchema),
  Chunk: mongoose.model('Chunk', chunkSchema),
  PendingAction: mongoose.model('PendingAction', pendingActionSchema),
};
