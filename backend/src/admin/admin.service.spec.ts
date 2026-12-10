import type { Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { AdminUser } from './admin-user.entity.js';
import { AdminService } from './admin.service.js';
import { hashPassword, verifyPassword } from './password.js';

function makeRepository() {
  return {
    count: vi.fn().mockResolvedValue(0),
    findOne: vi.fn().mockResolvedValue(null),
    create: vi.fn((input: Partial<AdminUser>) => input),
    save: vi.fn(async (input: Partial<AdminUser>) => input),
  };
}

function makeService(repository: ReturnType<typeof makeRepository>) {
  return new AdminService(repository as unknown as Repository<AdminUser>);
}

function admin(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 'admin-id',
    username: 'admin',
    passwordHash: '',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('AdminService.ensureInitialAdmin', () => {
  it('creates the admin when none exists', async () => {
    const repository = makeRepository();
    const service = makeService(repository);

    await service.ensureInitialAdmin('admin', 'secret-password');

    const created = repository.create.mock.calls[0]?.[0];
    expect(created?.username).toBe('admin');
    expect(created?.passwordHash).toBeDefined();
    await expect(
      verifyPassword('secret-password', created?.passwordHash ?? ''),
    ).resolves.toBe(true);
  });

  it('leaves an existing admin untouched', async () => {
    const repository = makeRepository();
    repository.count.mockResolvedValue(1);
    const service = makeService(repository);

    await service.ensureInitialAdmin('admin', 'secret-password');

    expect(repository.save).not.toHaveBeenCalled();
  });
});

describe('AdminService.updateAccount', () => {
  it('changes the username and password after checking the current one', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(
      admin({ passwordHash: await hashPassword('secret-password') }),
    );
    const service = makeService(repository);

    const saved = await service.updateAccount('admin-id', {
      currentPassword: 'secret-password',
      username: 'owner',
      newPassword: 'new-secret-password',
    });

    expect(saved.username).toBe('owner');
    await expect(
      verifyPassword('new-secret-password', saved.passwordHash),
    ).resolves.toBe(true);
  });

  it('rejects a wrong current password without saving', async () => {
    const repository = makeRepository();
    repository.findOne.mockResolvedValue(
      admin({ passwordHash: await hashPassword('secret-password') }),
    );
    const service = makeService(repository);

    await expect(
      service.updateAccount('admin-id', {
        currentPassword: 'wrong-password',
        username: 'owner',
      }),
    ).rejects.toThrow('The current password is not correct.');
    expect(repository.save).not.toHaveBeenCalled();
  });
});
