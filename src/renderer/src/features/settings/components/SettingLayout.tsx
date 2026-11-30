import { Card, theme, Typography } from "antd";
import type { ReactNode } from "react";

const { Paragraph, Text, Title } = Typography;

type SettingHeaderProps = {
  title: string;
  description: string;
  extra?: ReactNode;
};

export const SettingHeader = ({ title, description, extra }: SettingHeaderProps) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0">
      <Title level={4} className="mb-0.5!">
        {title}
      </Title>
      <Paragraph type="secondary" className="mb-0!">
        {description}
      </Paragraph>
    </div>
    {extra ? <div className="shrink-0">{extra}</div> : null}
  </div>
);

export const SettingCard = ({ children }: { children: ReactNode }) => (
  <Card styles={{ body: { padding: 0 } }}>{children}</Card>
);

type SettingRowProps = {
  title: string;
  description: string;
  required?: boolean;
  children: ReactNode;
};

export const SettingRow = ({ title, description, required, children }: SettingRowProps) => {
  const { token } = theme.useToken();

  return (
    <div
      className="grid grid-cols-1 gap-3 border-b px-5 py-4 last:border-b-0 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6"
      style={{ borderColor: token.colorBorderSecondary }}
    >
      <div className="min-w-0">
        <Text strong>
          {title}
          {required ? <span className="ml-1 text-red-500">*</span> : null}
        </Text>
        <Text type="secondary" className="mt-0.5 block text-[13px] leading-5">
          {description}
        </Text>
      </div>
      <div className="min-w-0 self-center">{children}</div>
    </div>
  );
};

export const SettingActions = ({ children }: { children: ReactNode }) => (
  <div className="mt-4 flex justify-end gap-2">{children}</div>
);
