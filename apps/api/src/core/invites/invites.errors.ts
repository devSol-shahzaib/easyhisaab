import { AppException } from '../http/app-exception.js';

/** The token is unknown, used, cancelled or expired. */
export class InviteInvalidException extends AppException {
  constructor() {
    super(
      'INVITE_INVALID',
      'This invite is not valid any more, ask for a new one',
    );
  }
}
