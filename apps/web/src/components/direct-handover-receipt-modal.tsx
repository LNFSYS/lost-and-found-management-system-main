import { useRef } from "react";
import { FileText, Printer, X } from "lucide-react";
import { useModalFocus } from "../hooks/use-modal-focus";
import type { DirectHandoverMinutesDetail } from "../services/workflow-types";
import "./receipt-document.css";

export interface DirectHandoverReceiptModalProps {
  minutes: DirectHandoverMinutesDetail;
  onClose: () => void;
}

function extractCity(location?: string | null): string {
  if (!location) return "Đà Nẵng";
  if (/hồ chí minh|tp\.?hcm|quận 9|thủ đức/i.test(location)) return "TP. Hồ Chí Minh";
  if (/quy nhơn/i.test(location)) return "Quy Nhơn";
  if (/cần thơ/i.test(location)) return "Cần Thơ";
  return "Đà Nẵng";
}

function formatAdministrativeDate(dateInput?: string | Date | null, location = "Đà Nẵng") {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) {
    return `${location}, ngày ... tháng ... năm ...`;
  }
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  return `${location}, ngày ${day} tháng ${month} năm ${year}`;
}

function formatAdministrativeTime(dateInput?: string | Date | null) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) {
    return ".... giờ .... phút, ngày ..../..../........";
  }
  const hours = d.getHours().toString().padStart(2, "0");
  const minutes = d.getMinutes().toString().padStart(2, "0");
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  return `${hours} giờ ${minutes} phút, ngày ${day} tháng ${month} năm ${year}`;
}

export function DirectHandoverReceiptModal({ minutes, onClose }: DirectHandoverReceiptModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useModalFocus(modalRef, true, onClose);

  const city = extractCity(minutes.handoverLocation);
  const effectiveDate = minutes.owner.confirmedAt || minutes.finder.confirmedAt || minutes.handoverAt;
  const locationLine = formatAdministrativeDate(effectiveDate, city);
  const timeFormatted = formatAdministrativeTime(effectiveDate);
  const finderDisplayCccd = minutes.finder.cccd || minutes.finder.cccdMasked;
  const ownerDisplayCccd = minutes.owner.cccd || minutes.owner.cccdMasked || "............................................................";

  return (
    <div
      className="receipt-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Floating Action Toolbar */}
      <div className="receipt-toolbar receipt-no-print">
        <div className="receipt-toolbar__info">
          <FileText size={20} color="#0284c7" />
          <span>Biên bản bàn giao tài sản trực tiếp</span>
          <span className="receipt-toolbar__badge">Khổ A4</span>
        </div>
        <div className="receipt-toolbar__actions">
          <button
            type="button"
            className="receipt-btn-print"
            onClick={() => window.print()}
            title="In văn bản (Ctrl+P)"
          >
            <Printer size={18} />
            <span>In biên bản</span>
          </button>
          <button
            type="button"
            className="receipt-btn-close"
            onClick={onClose}
            aria-label="Đóng xem trước"
          >
            <X size={18} />
            <span>Đóng</span>
          </button>
        </div>
      </div>

      {/* Printable Sheet */}
      <div className="receipt-printable-container">
        <div
          ref={modalRef}
          className="receipt-paper"
          role="dialog"
          aria-modal="true"
          aria-label="Biên bản bàn giao tài sản trực tiếp"
          tabIndex={-1}
        >
          {/* Header */}
          <div className="receipt-header">
            <div className="receipt-header-left">
              <div className="receipt-org-title">TRƯỜNG ĐẠI HỌC FPT</div>
              <div className="receipt-dept-title">CỔNG THÔNG TIN THẤT LẠC - TÌM KIẾM</div>
              <div className="receipt-header-divider" />
              <div className="receipt-doc-number">Số: {minutes.documentNumber}</div>
            </div>

            <div className="receipt-header-right">
              <div className="receipt-national-title">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
              <div className="receipt-national-motto">Độc lập - Tự do - Hạnh phúc</div>
              <div className="receipt-national-divider" />
              <div className="receipt-date-location">{locationLine}</div>
            </div>
          </div>

          {/* Title */}
          <div className="receipt-title-block">
            <h1 className="receipt-title">BIÊN BẢN BÀN GIAO TÀI SẢN TRỰC TIẾP</h1>
            <p className="receipt-subtitle">
              (V/v: Bàn giao, hoàn trả trực tiếp tài sản thất lạc giữa người nhặt và chủ sở hữu)
            </p>
          </div>

          {/* Opening Paragraph */}
          <p className="receipt-intro">
            Hôm nay, vào hồi {timeFormatted}, tại {minutes.handoverLocation}, chúng tôi gồm có:
          </p>

          {/* Parties Section */}
          <div className="receipt-section">
            <div className="receipt-section-title">I. CÁC BÊN THAM GIA BÀN GIAO</div>

            <div className="receipt-party-box">
              <div className="receipt-party-title">1. ĐẠI DIỆN BÊN GIAO TÀI SẢN (BÊN A - NGƯỜI NHẶT ĐƯỢC):</div>
              <div className="receipt-info-grid">
                <div className="receipt-info-row">
                  <span className="receipt-label">- Họ và tên:</span>
                  <span className="receipt-value">{minutes.finder.fullName}</span>
                </div>
                <div className="receipt-info-row">
                  <span className="receipt-label">- Số ĐT:</span>
                  <span className="receipt-value">{minutes.finder.phone}</span>
                </div>
                <div className="receipt-info-row receipt-info-row--full">
                  <span className="receipt-label">- Số CCCD / CMND:</span>
                  <span className="receipt-value">{finderDisplayCccd}</span>
                </div>
              </div>
            </div>

            <div className="receipt-party-box">
              <div className="receipt-party-title">2. ĐẠI DIỆN BÊN NHẬN TÀI SẢN (BÊN B - NGƯỜI NHẬN):</div>
              <div className="receipt-info-grid">
                <div className="receipt-info-row">
                  <span className="receipt-label">- Họ và tên:</span>
                  <span className="receipt-value">{minutes.owner.fullName || "............................................................"}</span>
                </div>
                <div className="receipt-info-row">
                  <span className="receipt-label">- Số ĐT:</span>
                  <span className="receipt-value">{minutes.owner.phone || "............................................................"}</span>
                </div>
                <div className="receipt-info-row receipt-info-row--full">
                  <span className="receipt-label">- Số CCCD / CMND:</span>
                  <span className="receipt-value">{ownerDisplayCccd}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Handover Item Details */}
          <div className="receipt-section">
            <div className="receipt-section-title">II. THÔNG TIN CHI TIẾT TÀI SẢN BÀN GIAO</div>
            <table className="receipt-table">
              <tbody>
                <tr>
                  <td className="receipt-table-label">Số biên bản</td>
                  <td>
                    <span className="receipt-badge-code">{minutes.documentNumber}</span>
                  </td>
                </tr>
                <tr>
                  <td className="receipt-table-label">Mã hồ sơ lịch hẹn</td>
                  <td>
                    <span className="receipt-badge-code">{minutes.appointmentId}</span>
                  </td>
                </tr>
                <tr>
                  <td className="receipt-table-label">Tên tài sản</td>
                  <td><strong>{minutes.itemTitle}</strong></td>
                </tr>
                <tr>
                  <td className="receipt-table-label">Số lượng bàn giao</td>
                  <td>{minutes.itemQuantity} món</td>
                </tr>
                <tr>
                  <td className="receipt-table-label">Phụ kiện kèm theo</td>
                  <td>{minutes.accessories || "Không có phụ kiện kèm theo"}</td>
                </tr>
                <tr>
                  <td className="receipt-table-label">Tình trạng ngoại quan bàn giao</td>
                  <td>{minutes.conditionNotes}</td>
                </tr>
                <tr>
                  <td className="receipt-table-label">Địa điểm bàn giao</td>
                  <td>{minutes.handoverLocation}</td>
                </tr>
                {minutes.status === "DISPUTED" && minutes.disputeReason && (
                  <tr>
                    <td className="receipt-table-label">Ghi chú đối soát</td>
                    <td>{minutes.disputeReason}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Terms and Non-Dispute Commitment */}
          <div className="receipt-section">
            <div className="receipt-section-title">III. ĐIỀU KHOẢN CAM KẾT VÀ XÁC NHẬN</div>
            <div className="receipt-terms">
              <p>
                Hai bên đã cùng nhau kiểm tra, đối chiếu thực tế và thống nhất bàn giao tài sản với các nội dung cam kết sau đây:
              </p>
              <p>
                <strong>1. Xác nhận giao nhận đủ tài sản:</strong> Bên B (Người nhận) xác nhận đã kiểm tra kỹ lưỡng, đối chiếu thông tin và nhận lại đúng, đủ toàn bộ tài sản nêu trên cùng phụ kiện kèm theo đúng với tình trạng nguyên vẹn được ghi nhận tại thời điểm bàn giao, không phát sinh hư hỏng hay thiếu hụt nào.
              </p>
              <p>
                <strong>2. Trách nhiệm pháp lý &amp; thông tin CCCD:</strong> Hai bên cam kết chịu hoàn toàn trách nhiệm trước pháp luật về tính chính xác, trung thực của các thông tin cá nhân, số CCCD đã cung cấp và quyền sở hữu hợp pháp đối với tài sản được bàn giao. Dữ liệu CCCD được mã hóa, lưu trữ an toàn phục vụ đối soát theo quy định.
              </p>
              <p>
                <strong>3. Cam kết không khiếu nại:</strong> Hai bên cam đoan tự chịu trách nhiệm về giao nhận trực tiếp và không có bất kỳ khiếu nại, khiếu kiện nào đối với Cổng thông tin Thất lạc - Tìm kiếm, Phòng Dịch vụ Sinh viên và Trường Đại học FPT sau khi đã xác nhận hoàn tất biên bản.
              </p>
              <p>
                Biên bản được lập thành 02 (hai) bản có giá trị đối chiếu như nhau, Bên A giữ 01 bản, Bên B giữ 01 bản và được lưu trữ điện tử trên hệ thống. Biên bản có hiệu lực kể từ thời điểm hai bên xác nhận.
              </p>
            </div>
          </div>

          {/* Signatures */}
          <div className="receipt-signatures">
            <div className="receipt-signature-col">
              <div className="receipt-signature-role">NGƯỜI GIAO TÀI SẢN</div>
              <div className="receipt-signature-guide">(Ký và ghi rõ họ tên)</div>
              <div className="receipt-signature-space">
                {minutes.finder.confirmedAt && (
                  <span style={{ fontSize: "9.5pt", fontStyle: "italic", color: "#15803d" }}>
                    (Đã xác nhận điện tử lúc {formatAdministrativeTime(minutes.finder.confirmedAt)})
                  </span>
                )}
              </div>
              <div className="receipt-signature-name">{minutes.finder.fullName}</div>
            </div>

            <div className="receipt-signature-col">
              <div className="receipt-signature-role">NGƯỜI NHẬN TÀI SẢN</div>
              <div className="receipt-signature-guide">(Ký và ghi rõ họ tên)</div>
              <div className="receipt-signature-space">
                {minutes.owner.confirmedAt && (
                  <span style={{ fontSize: "9.5pt", fontStyle: "italic", color: "#15803d" }}>
                    (Đã xác nhận điện tử lúc {formatAdministrativeTime(minutes.owner.confirmedAt)})
                  </span>
                )}
              </div>
              <div className="receipt-signature-name">{minutes.owner.fullName || "................................................"}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
