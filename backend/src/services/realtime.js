'use strict';

/**
 * Socket.IO registry. Rooms:
 *   user:<id>     every socket of a user (all apps)
 *   trip:<id>     customer + driver + watching staff for live tracking
 *   drivers:online, staff:ops   broadcast groups
 *   merchant:<id> merchant portal sessions
 */
let io = null;

function setIo(instance) { io = instance; }
function getIo() { return io; }

function emitToUser(userId, event, payload) { io?.to(`user:${userId}`).emit(event, payload); }
function emitToTrip(tripId, event, payload) { io?.to(`trip:${tripId}`).emit(event, payload); }
function emitToMerchant(merchantId, event, payload) { io?.to(`merchant:${merchantId}`).emit(event, payload); }
function emitToStaff(event, payload) { io?.to('staff:ops').emit(event, payload); }

module.exports = { setIo, getIo, emitToUser, emitToTrip, emitToMerchant, emitToStaff };
