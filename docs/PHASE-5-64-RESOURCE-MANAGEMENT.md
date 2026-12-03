# Phase 5.64 — Intelligent Production Resource Management & Studio Capacity Planning

## Delivered
- Studio capacity metadata: maximum crew, camera inputs, audio inputs and lighting positions.
- Festival-scoped equipment inventory with quantities and available/maintenance/retired states.
- Configurable staffing-role and equipment-type requirements.
- Time-window reservations linked to studios, inventory and optional program schedule entries.
- Database-side overlap and quantity validation: room reservations cannot overlap and equipment reservations cannot exceed available quantity.
- Readiness snapshots showing configured requirement coverage, staffing gaps and studio capacity metadata.
- Realtime publication for inventory, requirements and reservations.

## Security
RLS is enabled on all new tables. Festival owners and director, technical director, producer and stage manager roles manage resources; festival staff can read. Anonymous privileges are revoked and authenticated grants are explicit. The reservation validation trigger uses a private-schema function with an empty search path.

## Limitations
Staffing gaps use confirmed Phase 5.63 shifts and explicitly configured role targets; no staffing requirements are assumed. Inventory is manually maintained, not sensor-connected hardware. Readiness is a configured-target ratio, not a physical broadcast certification. Capacity values are metadata and do not automatically reject shifts or schedule entries that exceed capacity. No sample inventory or requirements are seeded; a lead must configure them. Multi-account and physical equipment testing require actual crew accounts and equipment.

