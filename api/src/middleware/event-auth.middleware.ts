import { Request, Response, NextFunction } from 'express';
import { eventTokenService } from '../services/event-token.service';

export interface EventAuthenticatedRequest extends Request {
  eventId: string;
}

/**
 * The event token comes in `x-event-token`, so that `Authorization` stays free
 * for the account login of an organizer. `Authorization` is accepted as well.
 */
function extractEventToken(req: Request): string | null {
  const header = req.headers['x-event-token'];
  if (typeof header === 'string' && header) {
    return header;
  }
  const authHeader = req.headers.authorization;
  return authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null;
}

export function sendInvalidEventToken(res: Response): void {
  res.status(401).json({
    error: 'INVALID_EVENT_TOKEN',
    message: 'Bitte gib das Kennwort noch einmal ein.',
  });
}

/**
 * Middleware that requires a valid event token, which guests get for the
 * Kennwort. Attaches the event of the token to the request.
 */
export function requireEventAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const token = extractEventToken(req);
  const payload = token ? eventTokenService.verify(token) : null;

  if (!payload) {
    sendInvalidEventToken(res);
    return;
  }

  (req as EventAuthenticatedRequest).eventId = payload.eventId;
  next();
}

/** Event of a request that passed requireEventAuth. */
export function getAuthenticatedEventId(req: Request): string {
  const { eventId } = req as Partial<EventAuthenticatedRequest>;
  if (!eventId) {
    throw new Error('Route is missing requireEventAuth');
  }
  return eventId;
}
