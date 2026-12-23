import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppEntity } from '../database/app.entity.js';
import { User } from '../users/user.entity.js';

/** One login. Every refresh token that descends from it belongs to it, so revoking it ends the login. */
@Entity('refresh_token_families')
export class RefreshTokenFamily extends AppEntity {
  /** The id `@nestjs/authentication` gives the family. It is not a UUID, so it can't be our primary key. */
  @Column('text', { unique: true })
  key: string;

  @Index()
  @Column('uuid')
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn()
  user?: User;

  /** The login ends here however often it is refreshed. */
  @Index()
  @Column('timestamptz')
  expiresAt: Date;

  @Column('timestamptz', { nullable: true })
  revokedAt: Date | null;
}

@Entity('refresh_tokens')
export class RefreshToken extends AppEntity {
  /** SHA-256 of the token. The token itself is never stored. */
  @Column('text', { unique: true })
  tokenHash: string;

  @Index()
  @Column('uuid')
  familyId: string;

  @ManyToOne(() => RefreshTokenFamily, { onDelete: 'CASCADE' })
  @JoinColumn()
  family: RefreshTokenFamily;

  @Column('timestamptz')
  expiresAt: Date;

  /** Set when the token is exchanged. Seeing it again after that means it was copied. */
  @Column('timestamptz', { nullable: true })
  usedAt: Date | null;

  /** Extra access token claims, carried over at every refresh. We set none today. */
  @Column('jsonb', { nullable: true })
  claims: Record<string, unknown> | null;
}
