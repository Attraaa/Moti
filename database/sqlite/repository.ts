import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { localDateKey, parseBatch, parseQuery, parseRecord, recordText } from '../contracts.ts';
import type { MinuteBucket, RecordDetail, RecordMode, StatisticsRow, Totals } from '../contracts.ts';
import { eyeFields, parseEyeBatch, parseEyeRecord } from '../eye.ts';
import type { EyeBucket, EyeDetail, EyeStatisticsRow, EyeTotals, HistoryPage } from '../eye.ts';
import { keyboardCountKey, parseKeyboardBatch, parseKeyboardQuery, parseKeyboardRecord } from '../keyboard.ts';
import type { KeyboardCount, KeyboardStored } from '../keyboard.ts';

const APPLICATION_ID = 0x4d4f5449;
/** Versions 1 and 2 were kept per account before the server version; this app never wrote them. */
const SCHEMA_VERSION = 3;
const PAGE = 100;

/** Records whose totals are the sums of their minute buckets. */
interface MinuteKind { records: string; buckets: string; fields: readonly string[]; fixed: readonly string[]; growing: readonly string[] }
const postureFields = ['runMs', 'validMs', 'scoreTimeSum', 'deviationMs', 'deviationEpisodeCount'] as const;
const POSTURE: MinuteKind = { records: 'posture_records', buckets: 'posture_buckets', fields: postureFields,
  fixed: ['mode', 'startedAt', 'offsetMinutes', 'scorePolicyVersion', 'habitPolicyVersion'],
  growing: [...postureFields, 'longestContinuousMs', 'updatedAt'] };
const EYE: MinuteKind = { records: 'eye_records', buckets: 'eye_buckets', fields: eyeFields,
  fixed: ['startedAt', 'offsetMinutes', 'policyVersion'], growing: [...eyeFields, 'updatedAt'] };
const RECORD_TABLES = [POSTURE.records, EYE.records, 'keyboard_records'];

const recordTable = (name: string) => `
  CREATE TABLE ${name}(id TEXT PRIMARY KEY, startDate TEXT NOT NULL, sequence INTEGER NOT NULL, digest TEXT NOT NULL, data TEXT NOT NULL) STRICT;
  CREATE INDEX ${name}_date ON ${name}(startDate);`;
const bucketTable = ({ records, buckets, fields }: MinuteKind) => `
  CREATE TABLE ${buckets}(recordId TEXT NOT NULL REFERENCES ${records}(id) ON DELETE CASCADE, minute INTEGER NOT NULL,
    date TEXT NOT NULL, hour TEXT NOT NULL, ${fields.map(field => `${field} REAL NOT NULL`).join(', ')}, PRIMARY KEY(recordId,minute)) STRICT;
  CREATE INDEX ${buckets}_date ON ${buckets}(date);`;
const SCHEMA = `
  CREATE TABLE store(generation INTEGER NOT NULL) STRICT;
  INSERT INTO store VALUES(0);
  ${RECORD_TABLES.map(recordTable).join('')}
  ${[POSTURE, EYE].map(bucketTable).join('')}
  CREATE TABLE keyboard_counts(recordId TEXT NOT NULL REFERENCES keyboard_records(id) ON DELETE CASCADE,
    key TEXT NOT NULL, date TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(recordId,key)) STRICT;
  CREATE INDEX keyboard_counts_date ON keyboard_counts(date);
  PRAGMA application_id=${APPLICATION_ID};
  PRAGMA user_version=${SCHEMA_VERSION};`;

type Row = Record<string, unknown>;
type Batch = { generation: number; sequence: number; record: { id: string; startedAt: number; offsetMinutes: number } };
const digestOf = (batch: unknown) => createHash('sha256').update(JSON.stringify(batch)).digest('hex');
const closeEnough = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.02, Math.abs(a) * 1e-10);
const sums = (fields: readonly string[], table = '') => fields.map(field => `COALESCE(SUM(${table}${field}),0) AS ${field}`).join(',');
const totalsOf = <T>(row: Row, fields: readonly string[]) => Object.fromEntries(fields.map(field => [field, Number(row[field])])) as T;

/** The records file of the app (front/electron/main.ts). Inputs come from the page, so every one is parsed before it reaches SQL. */
export class RecordRepository {
  private db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file, { timeout: 250 });
    try {
      const version = Number(this.db.prepare('PRAGMA user_version').get()!.user_version);
      const application = Number(this.db.prepare('PRAGMA application_id').get()!.application_id);
      if (version === 0) {
        if (application !== 0 || this.db.prepare('SELECT 1 FROM sqlite_master').get()) throw new Error('다른 데이터베이스 파일입니다. 원본을 보존했습니다.');
        this.transaction(() => this.db.exec(SCHEMA));
      } else if (version !== SCHEMA_VERSION || application !== APPLICATION_ID) {
        throw new Error('지원하지 않는 데이터베이스 버전입니다. 원본을 보존했습니다.');
      }
      if (this.integrity() !== 'ok') throw new Error('데이터베이스 무결성 검사에 실패했습니다. 원본을 보존했습니다.');
      // Running records are saved every second. NORMAL writes them without waiting for the disk each time (a USB stick
      // can take long); losing power can drop the last seconds but does not damage the file.
      this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL');
      // Whatever still says running was left by an app that ended without its last save.
      for (const table of RECORD_TABLES) {
        this.db.exec(`UPDATE ${table} SET data=json_set(data,'$.status','interrupted') WHERE json_extract(data,'$.status')='running'`);
      }
    } catch (error) { this.db.close(); throw error; }
  }

  private transaction(operation: () => void) {
    this.db.exec('BEGIN IMMEDIATE');
    try { operation(); this.db.exec('COMMIT'); }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  integrity() {
    const checks = this.db.prepare('PRAGMA quick_check').all();
    return checks.every(row => row.quick_check === 'ok') && this.db.prepare('PRAGMA foreign_key_check').all().length === 0 ? 'ok' : 'failed';
  }

  /** Deleting every record starts a new generation, which refuses batches of measurements begun before it. */
  generation() { return Number(this.db.prepare('SELECT generation FROM store').get()!.generation); }

  clear() {
    this.transaction(() => {
      for (const table of RECORD_TABLES) this.db.exec(`DELETE FROM ${table}`);
      this.db.exec('UPDATE store SET generation=generation+1');
    });
    // Deleted rows stay in the file until it is rebuilt.
    this.db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)');
    return this.generation();
  }

  /** Runs `store` unless this exact batch was already saved (a retry). It gets the record as saved before, or null. */
  private accept(table: string, batch: Batch, store: (previous: Row | null) => void) {
    const { record, sequence } = batch, digest = digestOf(batch);
    this.transaction(() => {
      if (batch.generation !== this.generation()) throw new Error('삭제된 기록의 저장 요청입니다. 새 측정을 시작해 주세요.');
      const saved = this.db.prepare(`SELECT sequence,digest,data FROM ${table} WHERE id=?`).get(record.id);
      if (saved && Number(saved.sequence) === sequence) {
        if (saved.digest !== digest) throw new Error('같은 순번에 다른 기록이 도착했습니다.');
        return;
      }
      if (sequence !== (saved ? Number(saved.sequence) + 1 : 0)) throw new Error('기록 순서가 일치하지 않습니다.');
      const previous = saved ? JSON.parse(String(saved.data)) as Row : null;
      if (previous && previous.status !== 'running') throw new Error('이미 종료된 기록입니다.');
      this.db.prepare(`INSERT INTO ${table} VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET sequence=excluded.sequence,digest=excluded.digest,data=excluded.data`)
        .run(record.id, localDateKey(record.startedAt, record.offsetMinutes), sequence, digest, JSON.stringify(record));
      store(previous);
    });
  }

  private writeMinutes(kind: MinuteKind, batch: Batch & { buckets: { minute: number }[] }) {
    const record = batch.record as Batch['record'] & Row;
    const shrank = (next: Row, old: Row, fields: readonly string[]) => fields.some(field => Number(next[field]) + 0.01 < Number(old[field]));
    this.accept(kind.records, batch, previous => {
      if (previous && kind.fixed.some(field => previous[field] !== record[field])) throw new Error('기록의 고정 정보가 변경되었습니다.');
      if (previous && shrank(record, previous, kind.growing)) throw new Error('기록 누적값이 감소했습니다.');
      const find = this.db.prepare(`SELECT * FROM ${kind.buckets} WHERE recordId=? AND minute=?`);
      const put = this.db.prepare(`INSERT OR REPLACE INTO ${kind.buckets} VALUES(${Array(4 + kind.fields.length).fill('?').join(',')})`);
      for (const bucket of batch.buckets as (Row & { minute: number })[]) {
        const old = find.get(record.id, bucket.minute);
        if (old && shrank(bucket, old, kind.fields)) throw new Error('시간 버킷 누적값이 감소했습니다.');
        const local = new Date(bucket.minute - record.offsetMinutes * 60_000).toISOString();
        put.run(record.id, bucket.minute, local.slice(0, 10), local.slice(11, 13), ...kind.fields.map(field => Number(bucket[field])));
      }
      const sum = this.db.prepare(`SELECT ${sums(kind.fields)} FROM ${kind.buckets} WHERE recordId=?`).get(record.id)!;
      if (kind.fields.some(field => !closeEnough(Number(sum[field]), Number(record[field])))) throw new Error('요약과 시간 버킷의 합계가 일치하지 않습니다.');
    });
  }

  private minutes<T>(kind: MinuteKind, id: string) {
    return this.db.prepare(`SELECT * FROM ${kind.buckets} WHERE recordId=? ORDER BY minute`).all(id)
      .map(row => totalsOf<T>(row, ['minute', ...kind.fields]));
  }

  private find(table: string, id: string) {
    const row = this.db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(recordText(id));
    if (!row) throw new Error('기록을 찾을 수 없습니다.');
    return JSON.parse(String(row.data)) as unknown;
  }

  write(input: unknown) { this.writeMinutes(POSTURE, parseBatch(input)); }

  detail(id: string): RecordDetail {
    return { record: parseRecord(this.find(POSTURE.records, id)), buckets: this.minutes<MinuteBucket>(POSTURE, id) };
  }

  /** One row per date, hour, mode and policy pair; a session across midnight counts on both dates. */
  statistics(input: unknown): StatisticsRow[] {
    const { from, to } = parseQuery(input);
    const rows = this.db.prepare(`SELECT b.date,b.hour,json_extract(r.data,'$.mode') AS mode,
      json_extract(r.data,'$.scorePolicyVersion') AS scorePolicyVersion, json_extract(r.data,'$.habitPolicyVersion') AS habitPolicyVersion,
      MAX(json_extract(r.data,'$.longestContinuousMs')) AS longestContinuousMs, json_group_array(r.id) AS recordIds, ${sums(postureFields)}
      FROM (SELECT recordId,date,hour,${sums(postureFields)} FROM ${POSTURE.buckets} WHERE date BETWEEN ? AND ? GROUP BY recordId,date,hour) b
      JOIN ${POSTURE.records} r ON r.id=b.recordId
      GROUP BY b.date,b.hour,mode,scorePolicyVersion,habitPolicyVersion ORDER BY b.date,b.hour`).all(from, to);
    return rows.map(row => {
      const recordIds = JSON.parse(String(row.recordIds)) as string[];
      return { date: String(row.date), hour: String(row.hour), mode: row.mode as RecordMode,
        scorePolicyVersion: String(row.scorePolicyVersion), habitPolicyVersion: String(row.habitPolicyVersion),
        longestContinuousMs: Number(row.longestContinuousMs), sessionCount: recordIds.length, recordIds, ...totalsOf<Totals>(row, postureFields) };
    });
  }

  writeEye(input: unknown) { this.writeMinutes(EYE, parseEyeBatch(input)); }

  eyeDetail(id: string): EyeDetail {
    return { record: parseEyeRecord(this.find(EYE.records, id)), buckets: this.minutes<EyeBucket>(EYE, id) };
  }

  eyeStatistics(input: unknown): EyeStatisticsRow[] {
    const { from, to } = parseQuery(input);
    const rows = this.db.prepare(`SELECT b.date,b.hour,json_extract(r.data,'$.policyVersion') AS policyVersion,
      COUNT(DISTINCT r.id) AS sessionCount, ${sums(eyeFields, 'b.')}
      FROM ${EYE.buckets} b JOIN ${EYE.records} r ON r.id=b.recordId WHERE b.date BETWEEN ? AND ?
      GROUP BY b.date,b.hour,policyVersion ORDER BY b.date,b.hour,policyVersion`).all(from, to);
    return rows.map(row => ({ date: String(row.date), hour: String(row.hour), policyVersion: String(row.policyVersion),
      sessionCount: Number(row.sessionCount), ...totalsOf<EyeTotals>(row, eyeFields) }));
  }

  /** Posture and eye records by the date they started, newest first, up to 100 a page. */
  history(input: unknown): HistoryPage {
    const { from, to, offset = 0 } = parseQuery(input);
    const rows = this.db.prepare(`SELECT data FROM (SELECT * FROM ${POSTURE.records} UNION ALL SELECT * FROM ${EYE.records})
      WHERE startDate BETWEEN ? AND ? ORDER BY json_extract(data,'$.startedAt') DESC,json_extract(data,'$.mode'),id LIMIT ? OFFSET ?`)
      .all(from, to, PAGE + 1, offset);
    return { hasMore: rows.length > PAGE, records: rows.slice(0, PAGE).map(row => {
      const record = JSON.parse(String(row.data)) as Row;
      return record.mode === 'eye' ? parseEyeRecord(record) : parseRecord(record);
    }) };
  }

  writeKeyboard(input: unknown) {
    const batch = parseKeyboardBatch(input), { record } = batch;
    this.accept('keyboard_records', batch, saved => {
      const previous = saved && parseKeyboardRecord(saved);
      if (previous) {
        for (const field of ['startedAt', 'offsetMinutes', 'policyVersion', 'recognitionVersion', 'nearbyCredit'] as const) {
          if (previous[field] !== record[field]) throw new Error('기록의 고정 정보가 변경되었습니다.');
        }
        if (previous.total > record.total || previous.updatedAt > record.updatedAt) throw new Error('기록 누적값이 감소했습니다.');
      }
      const counts = new Map(batch.counts.map(row => [keyboardCountKey(row), row]));
      for (const row of this.db.prepare('SELECT key,data FROM keyboard_counts WHERE recordId=?').all(record.id)) {
        if ((counts.get(String(row.key))?.count ?? 0) < (JSON.parse(String(row.data)) as KeyboardCount).count) throw new Error('키보드 집계 누적값이 감소했습니다.');
      }
      const put = this.db.prepare('INSERT OR REPLACE INTO keyboard_counts VALUES(?,?,?,?)');
      for (const [key, row] of counts) put.run(record.id, key, row.date, JSON.stringify(row));
    });
  }

  keyboardDetail(id: string): KeyboardStored {
    return { record: parseKeyboardRecord(this.find('keyboard_records', id)), counts: this.keyboardCounts(id) };
  }

  /** Sessions that started or were typed in on the dates, with the counts of those dates only. */
  keyboardStatistics(input: unknown): KeyboardStored[] {
    const { from, to } = parseKeyboardQuery(input);
    const rows = this.db.prepare(`SELECT id,data FROM keyboard_records WHERE startDate BETWEEN ? AND ?
      OR id IN (SELECT recordId FROM keyboard_counts WHERE date BETWEEN ? AND ?) ORDER BY startDate,id`).all(from, to, from, to);
    return rows.map(row => ({ record: parseKeyboardRecord(JSON.parse(String(row.data))), counts: this.keyboardCounts(String(row.id), from, to) }));
  }

  private keyboardCounts(id: string, from = '', to = '9999') {
    return this.db.prepare('SELECT data FROM keyboard_counts WHERE recordId=? AND date BETWEEN ? AND ? ORDER BY key').all(id, from, to)
      .map(row => JSON.parse(String(row.data)) as KeyboardCount);
  }

  close() { this.db.close(); }
}
