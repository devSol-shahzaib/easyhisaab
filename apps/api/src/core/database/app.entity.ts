import {
  CreateDateColumn,
  DeleteDateColumn,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Columns every table has. Extend this instead of declaring them per entity. */
export abstract class AppEntity {
  // UUIDv7 is time-ordered: inserts stay at the end of the index and ids sort by creation time.
  // A client may send its own id (offline-created records); otherwise Postgres generates one.
  @PrimaryColumn('uuid', { default: () => 'uuidv7()' })
  id: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
