'use strict';

/**
 * Trip state machine. Every status change in the system goes through `assertTransition`
 * so that drivers, customers, agents and admins can only perform the moves their role allows.
 */
const ACTIVE = ['requested', 'searching', 'accepted', 'driver_arriving', 'arrived', 'in_progress'];
const TERMINAL = ['completed', 'cancelled_by_customer', 'cancelled_by_driver', 'cancelled_by_admin', 'no_driver_found'];

const TRANSITIONS = {
  requested:       { searching: ['system'], cancelled_by_customer: ['customer', 'agent'], cancelled_by_admin: ['admin'] },
  searching:       { accepted: ['driver'], no_driver_found: ['system'], cancelled_by_customer: ['customer', 'agent'], cancelled_by_admin: ['admin'] },
  accepted:        { driver_arriving: ['driver', 'system'], arrived: ['driver'], cancelled_by_customer: ['customer', 'agent'], cancelled_by_driver: ['driver'], searching: ['system'], cancelled_by_admin: ['admin'] },
  driver_arriving: { arrived: ['driver'], cancelled_by_customer: ['customer', 'agent'], cancelled_by_driver: ['driver'], searching: ['system'], cancelled_by_admin: ['admin'] },
  arrived:         { in_progress: ['driver'], cancelled_by_customer: ['customer', 'agent'], cancelled_by_driver: ['driver'], cancelled_by_admin: ['admin'] },
  in_progress:     { completed: ['driver', 'admin'], cancelled_by_admin: ['admin'] },
};

const TIMESTAMP_FOR = {
  accepted: 'accepted_at',
  arrived: 'arrived_at',
  in_progress: 'started_at',
  completed: 'completed_at',
  cancelled_by_customer: 'cancelled_at',
  cancelled_by_driver: 'cancelled_at',
  cancelled_by_admin: 'cancelled_at',
  no_driver_found: 'cancelled_at',
};

class TransitionError extends Error {
  constructor(from, to, actor) {
    super(`Transition ${from} → ${to} not allowed for ${actor}`);
    this.code = 'INVALID_TRANSITION';
    this.status = 409;
  }
}

function canTransition(from, to, actor) {
  const allowed = TRANSITIONS[from]?.[to];
  return Array.isArray(allowed) && allowed.includes(actor);
}

function assertTransition(from, to, actor) {
  if (!canTransition(from, to, actor)) throw new TransitionError(from, to, actor);
}

function isActive(status) { return ACTIVE.includes(status); }
function isTerminal(status) { return TERMINAL.includes(status); }

/**
 * Cancellation fee applies when the customer cancels after the driver has been waiting
 * or after a grace period from acceptance.
 */
function cancellationFeeApplies({ status, acceptedAt, arrivedAt, now = new Date() }, graceSeconds = 120) {
  if (status === 'arrived' && arrivedAt) return (now - new Date(arrivedAt)) / 1000 > graceSeconds;
  if (['accepted', 'driver_arriving'].includes(status) && acceptedAt) return (now - new Date(acceptedAt)) / 1000 > graceSeconds * 2;
  return false;
}

/** Map an actor's role to the state-machine actor */
function actorFromRole(role) {
  if (role === 'customer') return 'customer';
  if (role === 'driver') return 'driver';
  if (role === 'call_center_agent' || role === 'support_agent') return 'agent';
  if (role === 'admin' || role === 'super_admin') return 'admin';
  return 'system';
}

module.exports = {
  TRANSITIONS, ACTIVE, TERMINAL, TIMESTAMP_FOR, TransitionError,
  canTransition, assertTransition, isActive, isTerminal, cancellationFeeApplies, actorFromRole,
};
