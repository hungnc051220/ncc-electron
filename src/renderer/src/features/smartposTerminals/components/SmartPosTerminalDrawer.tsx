import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type { VnpaySposCounter, VnpaySposPaymentType, VnpaySposTerminal } from "@shared/types";
import { Alert, Button, Checkbox, Drawer, Form, Input, Select, Switch } from "antd";
import { useMemo, useState } from "react";
import {
  findCountersOfOtherTerminals,
  getBusyCounterLabel,
  getCounterLabel,
  getSmartPosAdminErrorMessage,
  getTerminalCounters,
  getTerminalState,
  NCC_TERMINAL_CODE_PATTERN,
  PAYMENT_TYPE_LABEL,
  PAYMENT_TYPE_ORDER,
  POS_SHORT_NAME_PATTERN,
  VNPAY_CODE_PATTERN
} from "../smartPosTerminals.utils";

type FormValues = {
  terminalCode: string;
  terminalName: string;
  merchantId: string;
  terminalId: string;
  supportedPaymentTypes: VnpaySposPaymentType[];
  posShortNames: string[];
  isActive: boolean;
};

interface SmartPosTerminalDrawerProps {
  /** null = thêm mới. */
  terminal: VnpaySposTerminal | null;
  /** Quầy có thể gán (tên quầy, máy đang dùng); rỗng với backend cũ: vẫn gõ được mã quầy. */
  counters: VnpaySposCounter[];
  existingCodes: string[];
  onClose: () => void;
  onSaved: (saved: VnpaySposTerminal, isNew: boolean) => void;
}

/** Mã không chứa khoảng trắng: bỏ ngay khi nhập (dán từ bảng VNPay hay kèm dấu cách). */
const trimCode = (value?: string) => value?.trim() ?? "";

/** Mã quầy gõ tay: bỏ khoảng trắng, bỏ trùng, giữ thứ tự chọn. */
const normalizeCounters = (values?: string[]) => [
  ...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))
];

const initialValues = (terminal: VnpaySposTerminal | null): FormValues => ({
  terminalCode: terminal?.terminalCode ?? "",
  terminalName: terminal?.terminalName ?? "",
  merchantId: terminal?.merchantId ?? "",
  terminalId: terminal?.terminalId ?? "",
  supportedPaymentTypes: terminal?.supportedPaymentTypes ?? [...PAYMENT_TYPE_ORDER],
  posShortNames: terminal ? getTerminalCounters(terminal) : [],
  isActive: terminal?.isActive ?? true
});

/**
 * Thêm / sửa một máy SmartPOS (`PUT terminals/{code}`, upsert). Một máy dùng chung cho nhiều quầy (mỗi quầy dùng tối
 * đa một máy). Quầy đang thuộc máy khác chỉ được chuyển sang khi quản trị xác nhận. Mã NCC không sửa được sau khi tạo.
 */
const SmartPosTerminalDrawer = ({
  terminal,
  counters,
  existingCodes,
  onClose,
  onSaved
}: SmartPosTerminalDrawerProps) => {
  const { message, modal } = useAntdApp();
  const [form] = Form.useForm<FormValues>();
  const [saving, setSaving] = useState(false);
  const isNew = !terminal;
  /** Mã máy POS của máy tính đang dùng: quản trị viên đứng tại quầy gán nhanh không gõ tay. */
  const currentPosShortName = useSettingPosStore((state) => state.posShortName)?.trim() || "";
  const watchedCounters = Form.useWatch("posShortNames", form);
  const formCounters = useMemo(() => watchedCounters ?? [], [watchedCounters]);
  const formCode = (Form.useWatch("terminalCode", form) ?? "").trim();
  const ownCode = terminal?.terminalCode ?? formCode;
  const busyCounter =
    terminal && getTerminalState(terminal) === "BUSY" ? getBusyCounterLabel(terminal) : null;
  const elsewhere = findCountersOfOtherTerminals(formCounters, counters, ownCode);

  const options = useMemo(
    () =>
      counters.map((counter) => {
        const owner =
          counter.terminalCode && counter.terminalCode !== ownCode
            ? ` · đang dùng ${counter.terminalCode}`
            : "";
        const name = `${getCounterLabel(counter.posShortName, counter.posName)} (${counter.posShortName})`;
        // `label`: danh sách chọn (kèm máy đang dùng); `tag`: ô đã chọn (chỉ tên quầy).
        return { value: counter.posShortName, label: `${name}${owner}`, tag: name };
      }),
    [counters, ownCode]
  );

  const save = async (values: FormValues, moveFromOtherTerminals: boolean) => {
    setSaving(true);
    try {
      const code = values.terminalCode.trim();
      const saved = await vnpaySposApi.upsertTerminal(code, {
        terminalName: values.terminalName.trim(),
        posShortNames: normalizeCounters(values.posShortNames),
        ...(moveFromOtherTerminals ? { moveFromOtherTerminals: true } : {}),
        merchantId: values.merchantId.trim(),
        terminalId: values.terminalId.trim(),
        supportedPaymentTypes: PAYMENT_TYPE_ORDER.filter((type) =>
          values.supportedPaymentTypes.includes(type)
        ),
        isActive: values.isActive
      });
      message.success(isNew ? "Thêm SmartPOS thành công" : "Cập nhật SmartPOS thành công");
      onSaved(saved, isNew);
    } catch (error) {
      message.error(getSmartPosAdminErrorMessage(error, "Lưu SmartPOS thất bại"));
    } finally {
      setSaving(false);
    }
  };

  /** Quầy đang thuộc SmartPOS khác: hỏi trước, không tự chuyển. */
  const confirmMoveThenSave = (values: FormValues) => {
    const moving = findCountersOfOtherTerminals(
      normalizeCounters(values.posShortNames),
      counters,
      values.terminalCode.trim()
    );
    if (!moving.length) return void save(values, false);
    modal.confirm({
      title: "Chuyển quầy sang máy này?",
      content: (
        <div data-testid="smartpos-move-confirm">
          <p className="mb-1">Các quầy sau đang dùng SmartPOS khác:</p>
          <ul className="my-0 pl-5">
            {moving.map((counter) => (
              <li key={counter.posShortName}>
                {getCounterLabel(counter.posShortName, counter.posName)} ({counter.posShortName}):
                đang dùng {counter.terminalCode}
              </li>
            ))}
          </ul>
          <p className="mt-1 mb-0">Sau khi lưu, các quầy này chỉ thanh toán trên máy này.</p>
        </div>
      ),
      okText: "Chuyển quầy",
      cancelText: "Quay lại",
      onOk: () => save(values, true)
    });
  };

  // API là upsert: thêm mới trùng mã có sẵn sẽ ghi đè máy đó → hỏi lại trước.
  const onFinish = (values: FormValues) => {
    if (!isNew || !existingCodes.includes(values.terminalCode.trim())) {
      return confirmMoveThenSave(values);
    }
    modal.confirm({
      title: "Mã SmartPOS đã tồn tại",
      content: `Máy ${values.terminalCode.trim()} đã có. Cập nhật máy hiện có bằng thông tin vừa nhập?`,
      okText: "Cập nhật máy hiện có",
      cancelText: "Quay lại",
      onOk: () => confirmMoveThenSave(values)
    });
  };

  const addCurrentCounter = () =>
    form.setFieldValue("posShortNames", normalizeCounters([...formCounters, currentPosShortName]));

  return (
    <Drawer
      open
      width={480}
      title={isNew ? "Thêm SmartPOS" : `Sửa SmartPOS ${terminal.terminalCode}`}
      maskClosable={!saving}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="primary" loading={saving} onClick={() => form.submit()}>
            Lưu
          </Button>
        </div>
      }
    >
      {busyCounter && (
        <Alert
          className="mb-4"
          type="info"
          showIcon
          data-testid="smartpos-busy-info"
          title={`Máy đang thanh toán tại ${busyCounter}`}
          description="Trong lúc này chưa tắt được máy, chưa đổi Merchant Code / Terminal Code và chưa bỏ được quầy đang thanh toán. Thêm hoặc bỏ quầy khác vẫn được."
        />
      )}
      <Form<FormValues>
        form={form}
        layout="vertical"
        name="smartpos-terminal"
        initialValues={initialValues(terminal)}
        onFinish={onFinish}
        disabled={saving}
      >
        <Form.Item<FormValues>
          name="terminalCode"
          normalize={trimCode}
          label="Mã SmartPOS (NCC)"
          extra="Mã do rạp tự đặt, dùng khi cài đặt trên máy SmartPOS."
          rules={[
            { required: true, message: "Nhập mã SmartPOS" },
            {
              pattern: NCC_TERMINAL_CODE_PATTERN,
              message: "Chỉ dùng chữ, số, - và _ (tối đa 50 ký tự)"
            }
          ]}
        >
          <Input disabled={!isNew} placeholder="SPOS-01" autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="terminalName"
          label="Tên máy"
          extra="Gợi ý: ghi kèm 4 số cuối số seri máy."
          rules={[
            { required: true, whitespace: true, message: "Nhập tên máy" },
            { max: 100, message: "Tối đa 100 ký tự" }
          ]}
        >
          <Input placeholder="SmartPOS 01 (seri …1234)" />
        </Form.Item>
        <Form.Item<FormValues>
          name="merchantId"
          normalize={trimCode}
          label="Merchant Code (VNPay)"
          extra="Mã đơn vị do VNPay cung cấp."
          rules={[
            { required: true, message: "Nhập Merchant Code" },
            { pattern: VNPAY_CODE_PATTERN, message: "Mã không hợp lệ" }
          ]}
        >
          <Input placeholder="Nhập Merchant Code do VNPay cấp" autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="terminalId"
          normalize={trimCode}
          label="Terminal Code (VNPay)"
          extra="Mã của máy SmartPOS do VNPay cung cấp."
          rules={[
            { required: true, message: "Nhập Terminal Code" },
            { pattern: VNPAY_CODE_PATTERN, message: "Mã không hợp lệ" }
          ]}
        >
          <Input placeholder="Nhập Terminal Code do VNPay cấp" autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="supportedPaymentTypes"
          label="Hình thức thanh toán"
          extra="Chỉ chọn hình thức VNPay đã bật cho máy."
          rules={[{ required: true, type: "array", min: 1, message: "Chọn ít nhất một hình thức" }]}
        >
          <Checkbox.Group
            options={PAYMENT_TYPE_ORDER.map((value) => ({
              value,
              label: PAYMENT_TYPE_LABEL[value]
            }))}
          />
        </Form.Item>
        <Form.Item<FormValues>
          name="posShortNames"
          normalize={normalizeCounters}
          label={
            formCounters.length > 1
              ? `Quầy sử dụng máy (${formCounters.length} quầy dùng chung)`
              : "Quầy sử dụng máy"
          }
          extra={
            <>
              Chọn hoặc gõ Mã máy POS trong Cài đặt của từng quầy (ví dụ M1). Nhiều quầy dùng chung
              một máy; mỗi quầy dùng tối đa một máy. Máy chỉ nhận một giao dịch tại một thời điểm.
              {currentPosShortName && !formCounters.includes(currentPosShortName) && (
                <div>
                  <Button
                    type="link"
                    size="small"
                    className="h-auto! p-0!"
                    onClick={addCurrentCounter}
                  >
                    Thêm quầy của máy này: {currentPosShortName}
                  </Button>
                </div>
              )}
            </>
          }
          rules={[
            {
              validator: (_, values?: string[]) =>
                (values ?? []).every((value) => POS_SHORT_NAME_PATTERN.test(value))
                  ? Promise.resolve()
                  : Promise.reject(new Error("Mã máy POS chỉ gồm chữ, số, - và _"))
            }
          ]}
        >
          <Select
            mode="tags"
            allowClear
            showSearch
            optionFilterProp="label"
            tokenSeparators={[",", " "]}
            options={options}
            optionLabelProp="tag"
            placeholder="Chọn quầy"
            aria-label="Quầy sử dụng máy"
            data-testid="smartpos-counters-select"
          />
        </Form.Item>
        {elsewhere.length > 0 && (
          <Alert
            className="-mt-2 mb-4"
            type="warning"
            showIcon
            data-testid="smartpos-counter-elsewhere"
            title={`${elsewhere
              .map((counter) => `${counter.posShortName} đang dùng ${counter.terminalCode}`)
              .join("; ")}.`}
            description="Khi lưu sẽ hỏi xác nhận chuyển quầy sang máy này."
          />
        )}
        <Form.Item<FormValues>
          name="isActive"
          label="Bật"
          valuePropName="checked"
          extra="Tắt: mọi quầy của máy không nhận yêu cầu thanh toán SmartPOS mới."
        >
          <Switch aria-label="Bật SmartPOS" />
        </Form.Item>
      </Form>
    </Drawer>
  );
};

export default SmartPosTerminalDrawer;
