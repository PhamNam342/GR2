import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Guide phụ trách Xe × Round (docs/database.md mục 4.9). Ô trống thì không có dòng. */
@Entity('round_bus_guides')
export class RoundBusGuide {
  @PrimaryColumn({ type: 'uuid', name: 'round_id' })
  roundId!: string;

  @PrimaryColumn({ type: 'uuid', name: 'trip_bus_id' })
  tripBusId!: string;

  @Column({ type: 'uuid', name: 'guide_id' })
  guideId!: string;
}
