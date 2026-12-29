import { QRCodeSVG } from 'qrcode.react';
import { RESULTS } from './constants';
import { criterionCode, groupCriteria } from './checklist';
import { EMPTY_ITEM, splitTitle, type Draft, type Person } from './draft';
import type { Criterion } from './pc03.api';
import { getPc03VerificationUrl } from './verification';

const BLANK = '……………………';

function filled(value: string): string {
  return value.trim() || BLANK;
}

function printDateTime(value: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!parts) return '… giờ … phút ngày … tháng … năm …………';
  const [, year, month, day, hour, minute] = parts;
  return `${hour} giờ ${minute} phút ngày ${day} tháng ${month} năm ${year}`;
}

function printDate(value: string): string {
  const [year, month, day] = value.split('-');
  return day ? `${day}/${month}/${year}` : '';
}

// Mẫu PC03 chỉ ghi họ tên sau "Ông/bà", không kèm cấp bậc ("Trung úy Nguyễn Văn A").
const RANK = /^(?:(?:thiếu|trung|thượng|đại)\s+(?:úy|uý|tá|tướng|sĩ|sỹ)|hạ\s+(?:sĩ|sỹ)|binh\s+(?:nhất|nhì))\s+/iu;

const printName = (name: string) =>
  name.normalize('NFC').trim().replace(/^(?:ông\/bà|ông|bà)(?=\s|[:.\-–]|$)\s*[:.\-–]?\s*/iu, '')
    .replace(RANK, '').toLocaleUpperCase('vi');

function PrintPeople({ people }: { people: Person[] }) {
  const rows = people.filter(({ name, title }) => name.trim() || title.trim());

  return (
    <>
      {(rows.length ? rows : people.slice(0, 1)).map(({ id, name, title }) => {
        const [personName, nameTitle] = splitTitle(name);
        return (
          <p key={id} className="pc03-person">
            <span>– Ông/bà: {filled(printName(personName))}</span>
            <span>Chức vụ: {filled(title.trim() || nameTitle)}</span>
          </p>
        );
      })}
    </>
  );
}

export function Pc03PrintReport({ draft, criteria, pdfHash }: { draft: Draft; criteria: Criterion[]; pdfHash: string | null }) {
  const verificationUrl = pdfHash && getPc03VerificationUrl(pdfHash);
  // Đã đánh giá xong và không có lỗi thì không phát sinh hạn khắc phục, không in dòng chấm.
  const nothingToFix = criteria.length > 0 && criteria.every(c => {
    const result = draft.items[c.id]?.result;
    return result ? result !== 'FAIL' : !c.isMandatory;
  });

  return (
    <article className="pc03-print">
      <p className="pc03-model">Mẫu số PC03</p>
      <div className="pc03-letterhead">
        <div>
          <div>{filled(draft.parentAgencyName)}</div>
          <strong>{filled(draft.inspectingAgencyName)}</strong>
          <hr />
        </div>
        <div>
          <strong>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong>
          <div><strong>Độc lập - Tự do - Hạnh phúc</strong></div>
          <hr />
        </div>
      </div>

      <h1>BIÊN BẢN KIỂM TRA</h1>
      <h2>Về phòng cháy, chữa cháy</h2>
      <hr />

      <p>Hồi {printDateTime(draft.startedAt)}, tại {filled(draft.facilityName)}.</p>
      <p>Địa chỉ: {filled(draft.facilityAddress)}</p>
      <p>Chúng tôi gồm:</p>
      <p>Đại diện: {filled(draft.inspectingAgencyName)}</p>
      <PrintPeople people={draft.attendees} />

      <p>Đã tiến hành kiểm tra về phòng cháy, chữa cháy đối với: {filled(draft.facilityName)}.</p>
      <p>Đại diện: {filled(draft.facilityManagerName)}</p>
      <PrintPeople people={draft.representatives} />

      <h3>1. Nội dung và kết quả kiểm tra như sau:</h3>
      <p className="pc03-text">
        <strong>Nội dung cơ sở trình bày: </strong>{filled(draft.facilityStatement)}
      </p>
      <p className="pc03-text">
        <strong>Kết quả khắc phục lần trước: </strong>{filled(draft.previousRemediation)}
      </p>

      {groupCriteria(criteria).map(([title, rows]) => (
        <section key={title}>
          <h4>{title}</h4>
          <ul>
            {rows.map(c => {
              const code = criterionCode(c);
              const { result, note } = draft.items[c.id] ?? EMPTY_ITEM;
              const label = RESULTS.find(({ value }) => value === result)?.label ?? 'Chưa đánh giá';

              return (
                <li key={c.id}>
                  {code && code + ' · '}{c.content} <strong>{label}</strong>
                  {note.trim() && <div className="pc03-text">Ghi chú: {note.trim()}</div>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <p className="pc03-text">
        <strong>Kết luận kiểm tra: </strong>{filled(draft.conclusion)}
      </p>

      <h3>2. Kiến nghị:</h3>
      <p className="pc03-text">{filled(draft.recommendation)}</p>
      <p><strong>Hạn khắc phục: </strong>{printDate(draft.remediationDeadline) || (nothingToFix ? 'Không có' : BLANK)}</p>

      <section className="pc03-closing">
        <p>
          Biên bản được lập xong hồi {printDateTime(draft.finishedAt)}, gồm{' '}
          <span className="pc03-page-count">…</span> trang,
          được lập thành {filled(draft.copyCount)} bản, mỗi bên liên quan giữ 01 bản, đã đọc lại cho mọi người
          cùng nghe, công nhận đúng và nhất trí ký tên dưới đây.
        </p>

        {verificationUrl && (
          <figure className="pc03-verification">
            <a href={verificationUrl}>
              <QRCodeSVG value={verificationUrl} marginSize={4} level="M" title="Mã QR tra cứu biên bản PC03" />
            </a>
            <figcaption>
              Mã xác thực SHA-256<br /><code>{pdfHash}</code>
            </figcaption>
          </figure>
        )}

        <div className="pc03-signatures">
          <div>
            <strong>ĐẠI DIỆN CƠ SỞ</strong>
            <div><em>(Ký, đóng dấu, ghi rõ họ tên)</em></div>
          </div>
          <div>
            <strong>NGƯỜI CÓ LIÊN QUAN</strong>
            <div><em>(Ký, ghi rõ họ tên)</em></div>
          </div>
          <div>
            <strong>ĐẠI DIỆN ĐOÀN KIỂM TRA</strong>
            <div><em>(Ký, ghi rõ họ tên, chức vụ)</em></div>
          </div>
        </div>
      </section>
    </article>
  );
}
