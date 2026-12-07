export type JobStatus = "queued" | "processing" | "sent" | "failed" | "suppressed";
export type Outcome = "success" | "transient_error" | "disabled" | "duplicate";

export interface SimJob {
  id: string;
  status: JobStatus;
  attempts: number;
  nextAttemptAt: number;
  lockedAt: number | null;
  lockToken: string | null;
  notificationExists: boolean;
}

export interface Claim {
  jobId: string;
  workerId: string;
  lockToken: string;
  attempt: number;
}

export class NotificationQueueSimulation {
  readonly jobs = new Map<string, SimJob>();
  readonly delivered = new Set<string>();
  private tokenSequence = 0;

  constructor(readonly maxAttempts = 5, readonly leaseTtlMs = 600_000) {}

  add(id: string, now = 0): SimJob {
    if (this.jobs.has(id)) throw new Error("duplicate_job_id");
    const job: SimJob = {
      id, status: "queued", attempts: 0, nextAttemptAt: now,
      lockedAt: null, lockToken: null, notificationExists: false
    };
    this.jobs.set(id, job);
    return job;
  }

  claim(workerId: string, now: number): Claim | null {
    this.recoverExpired(now);
    const job = [...this.jobs.values()]
      .filter((item) => item.status === "queued" && item.nextAttemptAt <= now)
      .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt || a.id.localeCompare(b.id))[0];
    if (!job) return null;
    const lockToken = `sim-lock-${++this.tokenSequence}`;
    job.status = "processing";
    job.attempts += 1;
    job.lockedAt = now;
    job.lockToken = lockToken;
    return { jobId: job.id, workerId, lockToken, attempt: job.attempts };
  }

  recoverExpired(now: number): number {
    let recovered = 0;
    for (const job of this.jobs.values()) {
      if (job.status === "processing" &&
          (job.lockedAt === null || now - job.lockedAt >= this.leaseTtlMs)) {
        job.status = "queued";
        job.lockedAt = null;
        job.lockToken = null;
        job.nextAttemptAt = now;
        recovered++;
      }
    }
    return recovered;
  }

  finish(claim: Claim, outcome: Outcome, now: number): "sent" | "suppressed" | "queued" | "failed" | "lease_lost" {
    const job = this.jobs.get(claim.jobId);
    if (!job || job.status !== "processing" || job.lockToken !== claim.lockToken) return "lease_lost";

    if (outcome === "disabled") {
      this.release(job, "suppressed");
      return "suppressed";
    }
    if (outcome === "success" || outcome === "duplicate") {
      if (!job.notificationExists) {
        job.notificationExists = true;
        this.delivered.add(job.id);
      }
      this.release(job, "sent");
      return "sent";
    }

    if (claim.attempt >= this.maxAttempts) {
      this.release(job, "failed");
      return "failed";
    }
    const delaySeconds = Math.min(3600, 30 * (2 ** Math.min(claim.attempt, 7)));
    job.status = "queued";
    job.nextAttemptAt = now + delaySeconds * 1000;
    job.lockedAt = null;
    job.lockToken = null;
    return "queued";
  }

  private release(job: SimJob, status: "sent" | "suppressed" | "failed"): void {
    job.status = status;
    job.lockedAt = null;
    job.lockToken = null;
  }
}
