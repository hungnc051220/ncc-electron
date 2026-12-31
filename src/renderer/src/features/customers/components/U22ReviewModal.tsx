import { useApproveU22, useRejectU22 } from "@renderer/hooks/customers/useCustomerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { MemberCustomerProfile, U22Notice, U22RequestInfo } from "@shared/types";
import { Alert, Button, Checkbox, Descriptions, Input, Modal, Tag } from "antd";
import { useState } from "react";
import {
  classifyCustomerError,
  EMPTY,
  formatDateTime,
  formatDay,
  isU22Blocking,
  REASON_MAX_LENGTH,
  standardPhone,
  U22_REJECT_SUGGESTIONS,
  type CustomerError
} from "../customer.utils";
import { CustomerTierTag } from "./CustomerTags";

interface U22ReviewModalProps {
  customer: MemberCustomerProfile;
  request: U22RequestInfo;
  onClose: () => void;
  onOpenCustomer?: (id: number) => void;
}

/** Điều cần biết trước khi quyết định, theo thứ tự quan trọng. */
const NOTICE_EXPLANATION: Partial<Record<U22Notice, string>> = {
  MISSING_BIRTHDAY: "Bổ sung ngày sinh trong hồ sơ rồi mới duyệt được.",
  MISSING_ID_CARD: "Bổ sung số CCCD trong hồ sơ rồi mới duyệt được.",
  OVER_AGE: "Khách đã đủ 22 tuổi nên không duyệt được.",
  ID_CARD_IN_USE: "Số CCCD này đã được duyệt U22 ở khách hàng khác nên không duyệt được.",
  SAME_ID_CARD: "Số CCCD này có ở hồ sơ của khách hàng khác.",
  NEAR_AGE_LIMIT: "Ưu đãi U22 chỉ còn hiệu lực chưa tới 30 ngày."
};
const SAME_ID_CARD_NOTICES: ReadonlySet<U22Notice> = new Set(["ID_CARD_IN_USE", "SAME_ID_CARD"]);

/**
 * Đối chiếu giấy tờ và quyết định một yêu cầu U22. Duyệt không đổi mã thẻ, điểm hay hạng VIP/VVIP. Hồ sơ bị sửa sau
 * khi mở hộp thoại thì backend từ chối duyệt để nhân viên xem lại.
 */
const U22ReviewModal = ({ customer, request, onClose, onOpenCustomer }: U22ReviewModalProps) => {
  const { message } = useAntdApp();
  const approve = useApproveU22();
  const reject = useRejectU22();
  // Xác nhận chỉ có giá trị với đúng bản hồ sơ đang hiện: danh sách tự làm mới mà hồ sơ đã đổi thì phải đối chiếu lại
  const [checkedRevision, setCheckedRevision] = useState<string | null>(null);
  const checked = checkedRevision === customer.revision;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<CustomerError | null>(null);
  const isBlocked = request.notices.some(isU22Blocking);
  const isPending = approve.isPending || reject.isPending;
  const keepsTier = request.notices.includes("SPENDING_TIER");
  const { sameIdCardCustomerId } = request;

  const decide = async (action: () => Promise<unknown>, done: string) => {
    setError(null);
    try {
      await action();
      message.success(done);
      onClose();
    } catch (decisionError) {
      const classified = classifyCustomerError(decisionError, "Không lưu được quyết định");
      if (classified.kind === "u22Handled" || classified.kind === "notFound") {
        message.warning(classified.message);
        onClose();
        return;
      }
      setError(classified);
      // Hồ sơ vừa đổi: phải xem lại rồi mới xác nhận lần nữa
      if (classified.kind === "changed") setCheckedRevision(null);
    }
  };

  const onApprove = () =>
    decide(
      () => approve.mutateAsync({ id: customer.id, revision: customer.revision }),
      `Đã duyệt U22 cho ${customer.fullName}`
    );
  const onReject = () =>
    decide(
      () => reject.mutateAsync({ id: customer.id, reason: reason.trim() }),
      `Đã từ chối yêu cầu U22 của ${customer.fullName}`
    );

  const footer = rejecting ? (
    <>
      <Button disabled={isPending} onClick={() => setRejecting(false)}>
        Quay lại
      </Button>
      <Button
        danger
        type="primary"
        loading={reject.isPending}
        disabled={!reason.trim()}
        onClick={() => void onReject()}
      >
        Từ chối yêu cầu
      </Button>
    </>
  ) : (
    <>
      <Button danger disabled={isPending} onClick={() => setRejecting(true)}>
        Từ chối
      </Button>
      <Button
        type="primary"
        loading={approve.isPending}
        disabled={isBlocked || !checked}
        onClick={() => void onApprove()}
      >
        Duyệt U22
      </Button>
    </>
  );

  return (
    <Modal
      open
      title="Duyệt U22"
      width={600}
      onCancel={onClose}
      mask={{ closable: false }}
      destroyOnHidden
      footer={footer}
    >
      <div className="flex flex-col gap-3">
        {error && (
          <Alert
            type="error"
            showIcon
            title={error.message}
            action={
              error.customerId && onOpenCustomer ? (
                <Button size="small" onClick={() => onOpenCustomer(error.customerId!)}>
                  Mở hồ sơ
                </Button>
              ) : undefined
            }
          />
        )}
        {request.notices
          .filter((notice) => NOTICE_EXPLANATION[notice])
          .map((notice) => (
            <Alert
              key={notice}
              type={isU22Blocking(notice) ? "error" : "warning"}
              showIcon
              title={NOTICE_EXPLANATION[notice]}
              action={
                SAME_ID_CARD_NOTICES.has(notice) && sameIdCardCustomerId && onOpenCustomer ? (
                  <Button size="small" onClick={() => onOpenCustomer(sameIdCardCustomerId)}>
                    Mở hồ sơ
                  </Button>
                ) : undefined
              }
            />
          ))}
        <Descriptions
          bordered
          size="small"
          column={1}
          styles={{ label: { width: 170 } }}
          items={[
            { key: "name", label: "Họ và tên", children: <b>{customer.fullName}</b> },
            {
              key: "birthDay",
              label: "Ngày sinh",
              children: (
                <b>
                  {formatDay(customer.birthDay)}
                  {request.age !== null && ` (${request.age} tuổi)`}
                </b>
              )
            },
            { key: "idCard", label: "Số CCCD", children: <b>{customer.idCard ?? EMPTY}</b> },
            { key: "student", label: "Mã HSSV", children: customer.studentIdCard ?? EMPTY },
            {
              key: "phone",
              label: "Số điện thoại",
              children: standardPhone(customer.phone) ?? EMPTY
            },
            { key: "address", label: "Địa chỉ", children: customer.address ?? EMPTY },
            {
              key: "tier",
              label: "Hạng hiện tại",
              children: (
                <span className="flex flex-wrap items-center gap-2">
                  <CustomerTierTag tier={customer.tier} tierName={customer.tierName} />
                  {keepsTier && <span>Giữ hạng này và thêm ưu đãi U22</span>}
                </span>
              )
            },
            { key: "submitted", label: "Gửi lúc", children: formatDateTime(request.submittedAt) }
          ]}
        />
        {rejecting ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1">
              {U22_REJECT_SUGGESTIONS.map((suggestion) => (
                <Tag.CheckableTag
                  key={suggestion}
                  className="border-slate-300! dark:border-slate-600!"
                  checked={reason === suggestion}
                  onChange={() => setReason(suggestion)}
                >
                  {suggestion}
                </Tag.CheckableTag>
              ))}
            </div>
            <Input.TextArea
              autoFocus
              aria-label="Lý do từ chối"
              placeholder="Lý do từ chối (chỉ lưu nội bộ)"
              rows={2}
              maxLength={REASON_MAX_LENGTH}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
        ) : (
          !isBlocked && (
            <Checkbox
              checked={checked}
              onChange={(event) =>
                setCheckedRevision(event.target.checked ? customer.revision : null)
              }
            >
              Đã đối chiếu thông tin trên với giấy tờ của khách
            </Checkbox>
          )
        )}
      </div>
    </Modal>
  );
};

export default U22ReviewModal;
