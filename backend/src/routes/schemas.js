'use strict';

const { z } = require('zod');

const point = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().min(1).max(300),
  landmark: z.string().max(200).optional(),
});

const uuid = z.string().uuid();
const idParam = z.object({ id: uuid });
const service = z.enum(['ride_car', 'ride_comfort', 'moto_taxi', 'tricycle', 'package', 'food', 'shopping']);
const paymentMethod = z.enum(['orange_money', 'mtn_momo', 'cash', 'wallet']);
const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

module.exports = { z, point, uuid, idParam, service, paymentMethod, pagination };
