import { FilterOutlined } from "@ant-design/icons";
import { Button, DatePicker, Form, Modal } from "antd";
import dayjs from "dayjs";
import { startTransition, useEffect, useState } from "react";
import { getDefaultFilterValues, type ValuesProps } from "../usePrintTicketsState";

interface FilterProps {
  filterValues: ValuesProps;
  onSearch: (values: ValuesProps) => void;
}

const Filter = ({ filterValues, onSearch }: FilterProps) => {
  const [form] = Form.useForm<ValuesProps>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    form.setFieldsValue(filterValues);
  }, [filterValues, form]);

  const onClear = () => {
    setOpen(false);
    startTransition(() => {
      const defaultValues = getDefaultFilterValues();
      form.setFieldsValue(defaultValues);
      onSearch(defaultValues);
    });
  };

  // Mặc định là ngày hôm nay; chỉ báo đang lọc khi chọn ngày khác.
  const hasActiveFilter = !filterValues.projectDate.isSame(dayjs(), "day");

  return (
    <>
      <div className="relative">
        <Button variant="outlined" icon={<FilterOutlined />} onClick={() => setOpen(true)}>
          Bộ lọc
        </Button>
        {hasActiveFilter && (
          <div className="absolute right-0 top-0 z-10 size-3 translate-x-1/3 -translate-y-1/3">
            <span className="relative flex size-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex size-3 rounded-full bg-primary" />
            </span>
          </div>
        )}
      </div>
      <Modal
        title="Bộ lọc"
        open={open}
        okText="Tìm kiếm"
        okButtonProps={{ htmlType: "submit", autoFocus: true }}
        onCancel={() => setOpen(false)}
        forceRender
        modalRender={(dom) => (
          <Form
            layout="vertical"
            form={form}
            onFinish={(values) => {
              setOpen(false);
              onSearch(values);
            }}
          >
            {dom}
          </Form>
        )}
        footer={(_, { OkBtn, CancelBtn }) => (
          <>
            <CancelBtn />
            <Button onClick={onClear}>Xóa bộ lọc</Button>
            <OkBtn />
          </>
        )}
        width={400}
      >
        <Form.Item
          name="projectDate"
          label="Ngày chiếu"
          rules={[{ required: true, message: "Vui lòng chọn ngày chiếu" }]}
        >
          <DatePicker className="w-full" format="DD/MM/YYYY" allowClear={false} />
        </Form.Item>
      </Modal>
    </>
  );
};

export default Filter;
