import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import {
  DEFAULT_PAGE_SIZE,
  encodeCursor,
  likePattern,
  pageOf,
  parseCursorDate,
  parseCursorId,
  readCursor,
  type Paginated,
} from '../database/pagination.js';
import { isUniqueViolation } from '../database/query-errors.js';
import { Device } from './device.entity.js';
import {
  deviceTokenExpiresAt,
  deviceTokenLast4,
  deviceTokenPreview,
  generateDeviceToken,
  hashDeviceToken,
  isDeviceTokenExpired,
} from './device-token.js';
import type {
  CreateDeviceBody,
  ListDevicesQuery,
  UpdateDeviceBody,
} from './device.schemas.js';

export type DeviceView = {
  id: string;
  name: string;
  description: string;
  tokenValidityDays: number;
  tokenLast4: string;
  tokenPreview: string;
  tokenIssuedAt: string;
  tokenExpiresAt: string;
  createdAt: string;
};

export type IssuedDeviceToken = {
  device: DeviceView;
  accessToken: string;
};

@Injectable()
export class DevicesService {
  constructor(
    @InjectRepository(Device)
    private readonly devices: Repository<Device>,
  ) {}

  async list(
    query: ListDevicesQuery = { limit: DEFAULT_PAGE_SIZE },
  ): Promise<Paginated<DeviceView>> {
    const cursor = readCursor(query.cursor, ['createdAt', 'id']);
    const builder = this.devices
      .createQueryBuilder('d')
      .orderBy('d.createdAt', 'DESC')
      .addOrderBy('d.id', 'DESC')
      .take(query.limit + 1);

    if (cursor) {
      builder.andWhere(
        '(d.created_at < :createdAt OR (d.created_at = :createdAt AND d.id < :id))',
        {
          createdAt: parseCursorDate(cursor.createdAt),
          id: parseCursorId(cursor.id),
        },
      );
    }

    if (query.q) {
      builder.andWhere(
        "(d.name ILIKE :q ESCAPE '\\' OR d.description ILIKE :q ESCAPE '\\')",
        { q: likePattern(query.q) },
      );
    }

    const rows = await builder.getMany();
    const page = pageOf(rows, query.limit, (device) =>
      encodeCursor({
        createdAt: device.createdAt.toISOString(),
        id: device.id,
      }),
    );

    return {
      items: page.items.map(toDeviceView),
      nextCursor: page.nextCursor,
    };
  }

  async findById(id: string): Promise<Device> {
    const device = await this.devices.findOne({ where: { id } });
    if (!device) throw new NotFoundException('Device not found.');
    return device;
  }

  async create(input: CreateDeviceBody): Promise<IssuedDeviceToken> {
    const accessToken = generateDeviceToken();
    const saved = await this.save(
      this.devices.create({
        name: input.name,
        description: input.description,
        tokenHash: hashDeviceToken(accessToken),
        tokenLast4: deviceTokenLast4(accessToken),
        tokenIssuedAt: new Date(),
        tokenValidityDays: input.tokenValidityDays,
      }),
    );

    return { device: toDeviceView(saved), accessToken };
  }

  async update(id: string, input: UpdateDeviceBody): Promise<DeviceView> {
    const device = await this.findById(id);

    if (input.name !== undefined) device.name = input.name;
    if (input.description !== undefined) device.description = input.description;
    if (input.tokenValidityDays !== undefined) {
      device.tokenValidityDays = input.tokenValidityDays;
    }

    return toDeviceView(await this.save(device));
  }

  async remove(id: string): Promise<void> {
    const device = await this.findById(id);
    await this.devices.remove(device);
  }

  async rotateToken(id: string): Promise<IssuedDeviceToken> {
    const device = await this.findById(id);
    const accessToken = generateDeviceToken();

    device.tokenHash = hashDeviceToken(accessToken);
    device.tokenLast4 = deviceTokenLast4(accessToken);
    device.tokenIssuedAt = new Date();

    return { device: toDeviceView(await this.save(device)), accessToken };
  }

  async findByAccessToken(token: string): Promise<Device | null> {
    const device = await this.devices.findOne({
      where: { tokenHash: hashDeviceToken(token) },
    });

    if (!device || isDeviceTokenExpired(device)) return null;
    return device;
  }

  private async save(device: Device): Promise<Device> {
    try {
      return await this.devices.save(device);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A device with this name already exists.');
      }
      throw error;
    }
  }
}

export function toDeviceView(device: Device): DeviceView {
  return {
    id: device.id,
    name: device.name,
    description: device.description,
    tokenValidityDays: device.tokenValidityDays,
    tokenLast4: device.tokenLast4,
    tokenPreview: deviceTokenPreview(device.tokenLast4),
    tokenIssuedAt: device.tokenIssuedAt.toISOString(),
    tokenExpiresAt: deviceTokenExpiresAt(device).toISOString(),
    createdAt: device.createdAt.toISOString(),
  };
}
