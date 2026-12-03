import { afterEach, expect, it, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { User } from '../src/models/user.js';
import { Source } from '../src/models/source.js';
import { Entry } from '../src/models/entry.js';
import { Category } from '../src/models/category.js';
import { ReadReceipt } from '../src/models/readReceipt.js';
import { AuthToken } from '../src/models/authToken.js';
import * as agenda from '../src/services/agendaService.js';
import { deleteAccount } from '../src/controllers/me.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const next = vi.fn() as NextFunction;
const response = () => ({ status: vi.fn().mockReturnThis(), end: vi.fn(), clearCookie: vi.fn() });
const deleted = { acknowledged: true, deletedCount: 1 };
const request = (userId: string, body: unknown) => ({ userId, body, log: { info: vi.fn() } } as unknown as Request);

/** Stubs every collection the account owns and records the order the deletes ran in. */
function stubCollections(order: string[]) {
  const record = (name: string) => async () => {
    order.push(name);
    return deleted;
  };
  return {
    distinct: vi.spyOn(Source, 'distinct').mockResolvedValue(['source-a', 'source-b'] as never),
    sources: vi.spyOn(Source, 'deleteMany').mockImplementation(record('sources') as never),
    unschedule: vi.spyOn(agenda, 'unschedulePoll').mockResolvedValue(),
    entries: vi.spyOn(Entry, 'deleteMany').mockImplementation(record('entries') as never),
    receipts: vi.spyOn(ReadReceipt, 'deleteMany').mockImplementation(record('receipts') as never),
    categories: vi.spyOn(Category, 'deleteMany').mockImplementation(record('categories') as never),
    tokens: vi.spyOn(AuthToken, 'deleteMany').mockImplementation(record('tokens') as never),
    user: vi.spyOn(User, 'deleteOne').mockImplementation(record('user') as never),
  };
}

it('deletes everything the account owns, the user last, and clears the session cookie', async () => {
  const user = new User({ email: 'reader@example.com' });
  vi.spyOn(User, 'findById').mockResolvedValue(user);
  const order: string[] = [];
  const stubs = stubCollections(order);
  const res = response();

  // The schema lowercases, so the confirmation is forgiving about case.
  await deleteAccount(request(user.id, { email: 'Reader@Example.com' }), res as unknown as Response, next);

  const byUser = { userId: user.id };
  expect(stubs.distinct).toHaveBeenCalledWith('_id', byUser);
  for (const stub of [stubs.sources, stubs.entries, stubs.receipts, stubs.categories, stubs.tokens]) {
    expect(stub).toHaveBeenCalledWith(byUser);
  }
  expect(stubs.unschedule.mock.calls.map((call) => call[0])).toEqual(['source-a', 'source-b']);
  expect(stubs.user).toHaveBeenCalledWith({ _id: user.id });
  expect(order).toEqual(['sources', 'entries', 'receipts', 'categories', 'tokens', 'user']);
  expect(res.clearCookie).toHaveBeenCalledWith('arss_refresh', { path: '/api/v1/auth' });
  expect(res.status).toHaveBeenCalledWith(204);
});

it('refuses, and deletes nothing, when the confirmation is not the account’s email', async () => {
  const user = new User({ email: 'reader@example.com' });
  vi.spyOn(User, 'findById').mockResolvedValue(user);
  const order: string[] = [];
  stubCollections(order);
  const res = response();
  const attempt = (body: unknown) => deleteAccount(request(user.id, body), res as unknown as Response, next);

  await expect(attempt({ email: 'someone-else@example.com' })).rejects.toMatchObject({ status: 400, code: 'confirmation_mismatch' });
  await expect(attempt({})).rejects.toThrow();
  expect(order).toEqual([]);
  expect(res.clearCookie).not.toHaveBeenCalled();
});

it('leaves the user in place when a step fails, so the request can be repeated', async () => {
  const user = new User({ email: 'reader@example.com' });
  vi.spyOn(User, 'findById').mockResolvedValue(user);
  const order: string[] = [];
  const stubs = stubCollections(order);
  stubs.receipts.mockRejectedValueOnce(new Error('mongo went away'));
  const res = response();
  const attempt = () => deleteAccount(request(user.id, { email: user.email }), res as unknown as Response, next);

  await expect(attempt()).rejects.toThrow('mongo went away');
  expect(stubs.user).not.toHaveBeenCalled();
  expect(res.clearCookie).not.toHaveBeenCalled();

  await attempt();
  expect(order.at(-1)).toBe('user');
  expect(res.status).toHaveBeenCalledWith(204);
});
