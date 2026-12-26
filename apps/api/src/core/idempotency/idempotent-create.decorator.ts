import { applyDecorators } from '@nestjs/common';
import { Idempotent } from '@nestjs/idempotency';
import { ApiHeader } from '@nestjs/swagger';

/** For a route that creates something: a request sent again with the same key gets the first answer. */
export const IdempotentCreate = () =>
  applyDecorators(
    Idempotent(),
    ApiHeader({
      name: 'Idempotency-Key',
      required: false,
      description:
        'A new random value, such as a UUID, for each thing to create. Send the same one when retrying.',
      schema: { type: 'string', maxLength: 255 },
    }),
  );
