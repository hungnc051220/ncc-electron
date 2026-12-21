import { seatTypesApi } from "@renderer/api/seatTypes.api";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { showTimeSlotsApi } from "@renderer/api/showTimeSlots.api";
import { useCreateTicketPrice } from "@renderer/hooks/ticketPrices/useCreateTicketPrice";
import { useUpdateTicketPrice } from "@renderer/hooks/ticketPrices/useUpdateTicketPrice";
import { formatter } from "@renderer/lib/utils";
import type { PricingVersionProps, TicketPriceProps } from "@shared/types";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { FormProps } from "antd";
import { Alert, DatePicker, Form, Input, InputNumber, Modal, Select } from "antd";
import { useMemo } from "react";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { priceTableLabel } from "./priceTables/priceTables";

type FieldType = {
  versionCode: string;
  daypartId: number;
  positionId: number;
  price: number;
  pricingDate?: Dayjs;
};

/** Giá trị điền sẵn khi thêm giá từ một ô trống của ma trận; người dùng vẫn phải bấm lưu. */
export interface TicketPriceDialogDefaults {
  versionCode: string;
  daypartId: number;
  positionId: number;
  /** YYYY-MM-DD: ngày áp dụng khi thêm từ chế độ giá theo ngày cụ thể. */
  pricingDay?: string;
  daypartLabel?: string;
  positionLabel?: string;
}

interface TicketPriceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTicketPrice?: TicketPriceProps | null;
  defaults?: TicketPriceDialogDefaults | null;
  /**
   * Bảng giá đang sửa (bảng giá mới / bảng giá cũ đang hiển thị khi mở hộp thoại). Không truyền: bảng giá gốc như trước
   * (`api/pos/pricing`, backend chưa có bảng giá theo ngày hiệu lực). Giá theo ngày cụ thể chỉ chọn được trong phạm vi
   * áp dụng của bảng (ngày ngoài phạm vi dùng bảng giá khác nên giá đó không bao giờ được dùng).
   */
  priceTable?: PricingVersionProps | null;
}

/** Ngày (YYYY-MM-DD) nằm ngoài phạm vi áp dụng của bảng giá: ngày đó dùng bảng giá khác. */
const isOutsideTable = (day: Dayjs, table: PricingVersionProps | null | undefined) => {
  if (!table) return false;
  const value = day.format("YYYY-MM-DD");
  return (
    (!!table.effectiveFrom && value < table.effectiveFrom) ||
    (!!table.effectiveTo && value > table.effectiveTo)
  );
};

/** Thêm option đang chọn khi trang đầu của danh mục chưa có nó, để Select hiện tên thay vì id. */
const withSelectedOption = (
  options: { value: number; label: string }[],
  selected?: { value: number; label?: string }
) =>
  selected?.label && !options.some((option) => option.value === selected.value)
    ? [{ value: selected.value, label: selected.label }, ...options]
    : options;

const TicketPriceDialog = ({
  open,
  onOpenChange,
  editingTicketPrice,
  defaults,
  priceTable
}: TicketPriceDialogProps) => {
  const { message } = useAntdApp();

  const [form] = Form.useForm();
  const isEdit = !!editingTicketPrice;
  const versionId = priceTable && !priceTable.isBase ? priceTable.id : null;

  const createTicketPrice = useCreateTicketPrice(versionId);
  const updateTicketPrice = useUpdateTicketPrice(versionId);

  const {
    data: dayparts,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isFetchingNextPage
  } = useInfiniteQuery({
    queryKey: ["dayparts"],
    queryFn: ({ pageParam = 1 }) => showTimeSlotsApi.getAll({ current: pageParam, pageSize: 20 }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) => {
      const currentPage = pages.length;
      return currentPage < lastPage.pageCount ? currentPage + 1 : undefined;
    }
  });

  const {
    data: seatTypes,
    fetchNextPage: fetchNextPageSeatTypes,
    hasNextPage: hasNextPageSeatTypes,
    isFetching: isFetchingSeatTypes,
    isFetchingNextPage: isFetchingNextPageSeatTypes
  } = useInfiniteQuery({
    queryKey: ["seat-types"],
    queryFn: ({ pageParam = 1 }) => seatTypesApi.getAll({ current: pageParam, pageSize: 20 }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) => {
      const currentPage = pages.length;
      return currentPage < lastPage.pageCount ? currentPage + 1 : undefined;
    }
  });

  const selectedDaypart = useMemo(
    () =>
      editingTicketPrice
        ? { value: editingTicketPrice.daypartId, label: editingTicketPrice.daypart?.name }
        : defaults
          ? { value: defaults.daypartId, label: defaults.daypartLabel }
          : undefined,
    [editingTicketPrice, defaults]
  );
  const selectedPosition = useMemo(
    () =>
      editingTicketPrice
        ? { value: editingTicketPrice.positionId, label: editingTicketPrice.position?.name }
        : defaults
          ? { value: defaults.positionId, label: defaults.positionLabel }
          : undefined,
    [editingTicketPrice, defaults]
  );

  const daypartOptions = useMemo(() => {
    return withSelectedOption(
      dayparts?.pages.flatMap((page) =>
        page.data.map((item) => ({
          value: item.id,
          label: item.name
        }))
      ) ?? [],
      selectedDaypart
    );
  }, [dayparts, selectedDaypart]);

  const seatTypesOptions = useMemo(() => {
    return withSelectedOption(
      seatTypes?.pages.flatMap((page) =>
        page.data.map((item) => ({
          value: item.id,
          label: item.name
        }))
      ) ?? [],
      selectedPosition
    );
  }, [seatTypes, selectedPosition]);

  const pricingDate = Form.useWatch("pricingDate", form) as Dayjs | null | undefined;

  const onOk = () => form.submit();
  const onCancel = () => onOpenChange(false);

  const getInitialValues = (): Partial<FieldType> | undefined => {
    if (!editingTicketPrice) {
      if (!defaults) return undefined;
      return {
        versionCode: defaults.versionCode,
        daypartId: defaults.daypartId,
        positionId: defaults.positionId,
        // Trưa giờ máy: ngày gửi lên không lệch sang ngày khác khi đổi múi giờ.
        pricingDate: defaults.pricingDay ? dayjs(defaults.pricingDay).hour(12) : undefined
      };
    }
    return {
      versionCode: editingTicketPrice.versionCode,
      daypartId: editingTicketPrice.daypartId,
      positionId: editingTicketPrice.positionId,
      price: editingTicketPrice.price,
      pricingDate: editingTicketPrice.pricingDate
        ? dayjs(editingTicketPrice.pricingDate)
        : undefined
    };
  };

  const onFinish: FormProps<FieldType>["onFinish"] = (values: FieldType) => {
    if (!isEdit) {
      createTicketPrice.mutate(values, {
        onSuccess: () => {
          message.success("Thêm giá vé thành công");
          onCancel();
        },
        onError: (error: unknown) => {
          message.error(getApiErrorMessage(error, "Thêm giá vé thất bại"));
        }
      });
    } else {
      updateTicketPrice.mutate(
        { id: editingTicketPrice.id, dto: values },
        {
          onSuccess: () => {
            message.success("Cập nhật giá vé thành công");
            onCancel();
          },
          onError: (error: unknown) => {
            message.error(getApiErrorMessage(error, "Cập nhật giá vé thất bại"));
          }
        }
      );
    }
  };

  return (
    <Modal
      open={open}
      title={`${isEdit ? "Cập nhật giá vé" : "Thêm mới giá vé"}${priceTable ? ` · ${priceTableLabel(priceTable)}` : ""}`}
      onOk={onOk}
      onCancel={() => onOpenChange(false)}
      okButtonProps={{
        loading: createTicketPrice.isPending || updateTicketPrice.isPending
      }}
      cancelButtonProps={{
        disabled: createTicketPrice.isPending || updateTicketPrice.isPending
      }}
      width={600}
    >
      {priceTable && priceTable.usageCount > 0 && (
        <Alert
          className="mt-3"
          type="warning"
          showIcon
          data-testid="price-table-in-use-warning"
          title="Bảng giá này đã dùng để xác nhận giá suất chiếu: giá mới chỉ áp dụng cho suất xác nhận giá sau khi lưu, không đổi giá các suất đã lưu."
        />
      )}
      <Form form={form} layout="vertical" onFinish={onFinish} initialValues={getInitialValues()}>
        <div className="grid grid-cols-2 gap-x-4 mt-4">
          <Form.Item<FieldType>
            name="versionCode"
            label="Mã phiên bản"
            rules={[{ required: true, message: "Nhập tên mã phiên bản" }]}
          >
            <Input placeholder="Nhập mã phiên bản" />
          </Form.Item>
          <Form.Item<FieldType>
            name="positionId"
            label="Loại ghế"
            rules={[{ required: true, message: "Chọn loại ghế" }]}
          >
            <Select
              className="w-full"
              placeholder="Chọn loại ghế"
              options={seatTypesOptions}
              loading={isFetchingSeatTypes || isFetchingNextPageSeatTypes}
              onPopupScroll={(e) => {
                const target = e.target as HTMLElement;
                if (
                  hasNextPageSeatTypes &&
                  !isFetchingNextPageSeatTypes &&
                  target.scrollHeight - target.scrollTop <= target.clientHeight + 50
                ) {
                  fetchNextPageSeatTypes();
                }
              }}
            />
          </Form.Item>
        </div>
        <Form.Item<FieldType>
          name="daypartId"
          label="Khung giờ"
          rules={[{ required: true, message: "Chọn khung giờ" }]}
        >
          <Select
            className="w-full"
            placeholder="Chọn khung giờ"
            options={daypartOptions}
            loading={isFetching || isFetchingNextPage}
            onPopupScroll={(e) => {
              const target = e.target as HTMLElement;
              if (
                hasNextPage &&
                !isFetchingNextPage &&
                target.scrollHeight - target.scrollTop <= target.clientHeight + 50
              ) {
                fetchNextPage();
              }
            }}
          />
        </Form.Item>
        <Form.Item<FieldType>
          name="pricingDate"
          label="Ngày áp dụng"
          tooltip="Để trống: giá mặc định cho mọi ngày chiếu. Chọn ngày: giá chỉ áp dụng cho suất chiếu diễn ra đúng ngày đó (không phải ngày bắt đầu hiệu lực, ngày bán vé hay ngày tạo suất chiếu) và được ưu tiên hơn giá mặc định."
        >
          <DatePicker
            className="w-full"
            format="DD/MM/YYYY"
            placeholder="Chọn ngày áp dụng"
            disabledDate={(day) => isOutsideTable(day, priceTable)}
          />
        </Form.Item>
        <Alert
          className="mb-4"
          type={pricingDate ? "warning" : "info"}
          showIcon
          title={
            pricingDate
              ? `Giá riêng: chỉ áp dụng cho suất chiếu ngày ${pricingDate.format("DD/MM/YYYY")}.`
              : "Giá mặc định: áp dụng cho mọi ngày chiếu không có giá riêng."
          }
        />
        <Form.Item<FieldType>
          name="price"
          label="Giá vé"
          rules={[{ required: true, message: "Nhập giá vé" }]}
        >
          <InputNumber
            className="w-full"
            min={0}
            placeholder="Nhập giá vé"
            formatter={formatter}
            parser={(value) => value?.replace(/\$\s?|(,*)/g, "") as unknown as number}
            suffix="đ"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default TicketPriceDialog;
