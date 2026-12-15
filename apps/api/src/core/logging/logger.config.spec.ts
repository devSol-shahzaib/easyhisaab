import type { IncomingMessage, ServerResponse } from 'node:http';
import { requestId } from './logger.config.js';

function call(header?: string) {
  const req = {
    headers: header === undefined ? {} : { 'x-request-id': header },
  } as IncomingMessage;
  const setHeader = vi.fn();
  const id = requestId(req, { setHeader } as unknown as ServerResponse);
  return { id, setHeader };
}

describe('requestId', () => {
  it('reuses a safe incoming x-request-id and echoes it back', () => {
    const { id, setHeader } = call('abc-123_DEF');
    expect(id).toBe('abc-123_DEF');
    expect(setHeader).toHaveBeenCalledWith('x-request-id', 'abc-123_DEF');
  });

  it('generates a new id when the header is missing or unsafe', () => {
    expect(call().id).toMatch(/^[0-9a-f-]{36}$/);
    expect(call('bad\nline').id).toMatch(/^[0-9a-f-]{36}$/);
    expect(call('x'.repeat(129)).id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
