import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AccuracyPoint,
  DailyProcessingPoint,
  MonthlySoPoint,
  ProcessingTimePoint,
  StatusDistributionPoint,
} from '@/types';
import { STATUS_CONFIG } from '@/constants/status';
import { colors } from '@/styles/theme';
import { formatMoney, formatNumber } from '@/utils/format';
import { ChartCard } from './ChartCard';

/** สี series ที่ผ่าน CVD validation (slot 1–2) — ใช้กับกราฟ 2 series */
const SERIES = { a: '#257DE0', b: '#F47230' };
const SINGLE = colors.navy;
const GRID = '#EEF1F5';
const AXIS = { fontSize: 12, fill: '#6B7280' };
const tooltipStyle = { borderRadius: 8, border: '1px solid #E4E8EE', fontSize: 13 };
const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];

const tickInterval = (n: number) => (n > 45 ? Math.ceil(n / 12) : n > 20 ? 2 : 0);

export const DailyProcessingChart = ({ data }: { data: DailyProcessingPoint[] }) => (
  <ChartCard
    title="Daily Document Processing"
    subtitle="จำนวนเอกสารที่อัปโหลดและประมวลผลสำเร็จรายวัน"
    empty={!data.length}
    table={{
      columns: [
        { key: 'date', title: 'วันที่' },
        { key: 'uploaded', title: 'อัปโหลด', align: 'right' },
        { key: 'completed', title: 'สำเร็จ', align: 'right' },
        { key: 'error', title: 'ผิดพลาด', align: 'right' },
      ],
      rows: data,
    }}
  >
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={2} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={tickInterval(data.length)} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: 'rgba(30,58,95,0.06)' }}
          formatter={(v, name) => [formatNumber(Number(v)), name]}
          labelFormatter={(l, p) => {
            const err = (p?.[0]?.payload as DailyProcessingPoint | undefined)?.error ?? 0;
            return `${l} · ผิดพลาด ${err}`;
          }}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="uploaded" name="อัปโหลด" fill={SERIES.a} radius={BAR_RADIUS} maxBarSize={16} />
        <Bar dataKey="completed" name="สำเร็จ" fill={SERIES.b} radius={BAR_RADIUS} maxBarSize={16} />
      </BarChart>
    </ResponsiveContainer>
  </ChartCard>
);

export const StatusDistributionChart = ({ data }: { data: StatusDistributionPoint[] }) => {
  const rows = data.map((d) => ({ ...d, label: STATUS_CONFIG[d.status].labelTh }));
  return (
    <ChartCard
      title="Document Status Distribution"
      subtitle="สัดส่วนเอกสารตามสถานะ"
      empty={!data.length}
      table={{
        columns: [
          { key: 'status', title: 'สถานะ' },
          { key: 'label', title: 'คำอธิบาย' },
          { key: 'count', title: 'จำนวน', align: 'right' },
        ],
        rows,
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 32, left: 8, bottom: 0 }}>
          <CartesianGrid stroke={GRID} horizontal={false} />
          <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
          <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={110} interval={0} />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ fill: 'rgba(30,58,95,0.06)' }}
            formatter={(v) => [formatNumber(Number(v)), 'จำนวน']}
            labelFormatter={(l, p) => `${l} (${(p?.[0]?.payload as StatusDistributionPoint | undefined)?.status ?? ''})`}
          />
          <Bar dataKey="count" fill={SINGLE} radius={[0, 4, 4, 0]} maxBarSize={16} label={{ position: 'right', fontSize: 12, fill: '#374151' }} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
};

export const AccuracyChart = ({ data, threshold }: { data: AccuracyPoint[]; threshold: number }) => (
  <ChartCard
    title="AI Extraction Accuracy (Mock)"
    subtitle="ความแม่นยำเฉลี่ยของ AI ในการอ่านเอกสาร (%) — ข้อมูลจำลอง"
    empty={!data.length}
    table={{
      columns: [
        { key: 'date', title: 'วันที่' },
        { key: 'accuracy', title: 'ความแม่นยำ (%)', align: 'right' },
      ],
      rows: data,
    }}
  >
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={tickInterval(data.length)} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} domain={[80, 100]} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, 'ความแม่นยำ']} />
        <ReferenceLine
          y={threshold}
          stroke="#6B7280"
          strokeWidth={1.5}
          strokeDasharray="6 4"
          label={{ value: `เกณฑ์ ${threshold}%`, position: 'insideBottomRight', fontSize: 11, fill: '#6B7280' }}
        />
        <Line type="monotone" dataKey="accuracy" stroke={SINGLE} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  </ChartCard>
);

export const MonthlySoChart = ({ data }: { data: MonthlySoPoint[] }) => (
  <ChartCard
    title="Monthly Sales Order Created"
    subtitle="จำนวน Sales Order ที่สร้างใน SAP ย้อนหลัง 6 เดือน"
    empty={!data.length}
    table={{
      columns: [
        { key: 'month', title: 'เดือน' },
        { key: 'count', title: 'จำนวน SO', align: 'right' },
        { key: 'amountText', title: 'มูลค่ารวม', align: 'right' },
      ],
      rows: data.map((d) => ({ ...d, amountText: formatMoney(d.amount) })),
    }}
  >
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 20, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: 'rgba(30,58,95,0.06)' }}
          formatter={(v) => [formatNumber(Number(v)), 'จำนวน SO']}
          labelFormatter={(l, p) => `${l} · ${formatMoney((p?.[0]?.payload as MonthlySoPoint | undefined)?.amount)}`}
        />
        <Bar dataKey="count" fill={SINGLE} radius={BAR_RADIUS} maxBarSize={24} label={{ position: 'top', fontSize: 12, fill: '#374151' }} />
      </BarChart>
    </ResponsiveContainer>
  </ChartCard>
);

export const ProcessingTimeChart = ({ data }: { data: ProcessingTimePoint[] }) => (
  <ChartCard
    title="Average Processing Time"
    subtitle="เวลาเฉลี่ยตั้งแต่อัปโหลดจนพร้อมตรวจสอบ (นาที) — ข้อมูลจำลอง"
    empty={!data.length}
    table={{
      columns: [
        { key: 'date', title: 'วันที่' },
        { key: 'totalMin', title: 'รวม (นาที)', align: 'right' },
        { key: 'aiSec', title: 'AI อ่านเอกสาร (วินาที)', align: 'right' },
      ],
      rows: data,
    }}
  >
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={tickInterval(data.length)} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v) => [`${v} นาที`, 'เวลาเฉลี่ย']}
          labelFormatter={(l, p) => `${l} · AI ${(p?.[0]?.payload as ProcessingTimePoint | undefined)?.aiSec ?? '-'} วินาที`}
        />
        <Line type="monotone" dataKey="totalMin" stroke={SINGLE} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  </ChartCard>
);
