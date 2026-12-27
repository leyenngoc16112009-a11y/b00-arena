import React, { Suspense, lazy, useMemo, useState } from 'react';
import { SubjectBadge } from './SubjectBadge';
import type { B00Subject, SimulatorId, SimulatorMeta } from '../types/b00';
import { ChemElectroSim } from './sims/ChemElectroSim';
import { ChemTitrationSim } from './sims/ChemTitrationSim';
import { ChemLeChatelierSim } from './sims/ChemLeChatelierSim';
import { MathCubicSim } from './sims/MathCubicSim';
import { MathBayesSim } from './sims/MathBayesSim';
import { BioMolecularSim } from './sims/BioMolecularSim';
import { BioPhysioSim } from './sims/BioPhysioSim';

// three.js chỉ tải khi mở một mô phỏng 3D
const MathOxyz3DSim = lazy(() =>
  import('./sims/MathOxyz3DSim').then((m) => ({ default: m.MathOxyz3DSim }))
);
const ChemVseprElectroSim = lazy(() =>
  import('./sims/ChemVseprElectroSim').then((m) => ({ default: m.ChemVseprElectroSim }))
);
const BioMutationSim = lazy(() =>
  import('./sims/BioMutationSim').then((m) => ({ default: m.BioMutationSim }))
);

interface SimLabWorkspaceProps {
  onOpenFormulaHint: (query: string) => void;
}

const SIMULATORS: SimulatorMeta[] = [
  {
    id: 'chem_electro',
    order: 1,
    subject: 'Hóa học',
    shortTitle: 'Pin Daniell & Điện phân',
    title: 'Pin điện hóa Daniell Zn–Cu vs Bình điện phân CuSO₄',
    subtitle: 'Đảo dấu điện cực & định luật Faraday',
  },
  {
    id: 'chem_titration',
    order: 2,
    subject: 'Hóa học',
    shortTitle: 'Chuẩn độ Axit–Bazơ',
    title: 'Chuẩn độ Axit–Bazơ & Đường cong pH',
    subtitle: 'Vùng đệm pH = pKa & điểm tương đương',
  },
  {
    id: 'chem_lechatelier',
    order: 3,
    subject: 'Hóa học',
    shortTitle: 'Le Chatelier NH₃',
    title: 'Cân bằng Le Chatelier tổng hợp NH₃',
    subtitle: 'Nén piston, đun nóng & xúc tác Fe',
  },
  {
    id: 'math_cubic',
    order: 4,
    subject: 'Toán học',
    shortTitle: 'Hàm bậc 3 & Tiếp tuyến',
    title: 'Khảo sát hàm số bậc 3 & Tiếp tuyến đạo hàm',
    subtitle: 'Đổi màu theo dấu f′(x) & cực trị',
  },
  {
    id: 'math_bayes',
    order: 5,
    subject: 'Toán học',
    shortTitle: 'Cây xác suất & Bayes',
    title: 'Cây xác suất có điều kiện & Công thức Bayes',
    subtitle: 'Nghịch lý dương tính giả y khoa',
  },
  {
    id: 'bio_molecular',
    order: 6,
    subject: 'Sinh học',
    shortTitle: 'ADN & Operon Lac',
    title: 'Nhân đôi ADN – Phiên mã – Dịch mã & Operon Lac',
    subtitle: 'Cơ chế phân tử & đột biến vùng P/O/I',
  },
  {
    id: 'bio_physio',
    order: 7,
    subject: 'Sinh học',
    shortTitle: 'Synapse & Nephron',
    title: 'Synapse, Điện thế hoạt động & Đơn vị thận Nephron',
    subtitle: 'Xung thần kinh một chiều & hormone ADH',
  },
  {
    id: 'math_oxyz3d',
    order: 8,
    subject: 'Toán học',
    shortTitle: 'Oxyz 3D',
    title: 'Hình học không gian Oxyz',
    subtitle: 'Mặt phẳng, đường thẳng, mặt cầu, khoảng cách & góc',
  },
  {
    id: 'chem_vsepr_electro',
    order: 9,
    subject: 'Hóa học',
    shortTitle: 'VSEPR & dòng electron 3D',
    title: 'Hình học phân tử VSEPR, pin điện hóa và điện phân',
    subtitle: 'Hình dạng phân tử, chiều electron & ion',
  },
  {
    id: 'bio_mutation',
    order: 10,
    subject: 'Sinh học',
    shortTitle: 'Đột biến điểm 3D',
    title: 'Đột biến điểm trên gen',
    subtitle: 'Sửa bộ ba, xem polypeptide đổi ngay',
  },
];

type SubjectFilter = 'Tất cả' | B00Subject;
const SUBJECT_FILTERS: SubjectFilter[] = ['Tất cả', 'Hóa học', 'Toán học', 'Sinh học'];

export const SimLabWorkspace: React.FC<SimLabWorkspaceProps> = ({
  onOpenFormulaHint,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>('Tất cả');
  const [activeSimId, setActiveSimId] = useState<SimulatorId>('chem_electro');

  const visibleSims = useMemo(() => {
    if (subjectFilter === 'Tất cả') return SIMULATORS;
    return SIMULATORS.filter((s) => s.subject === subjectFilter);
  }, [subjectFilter]);

  const handleFilterChange = (next: SubjectFilter) => {
    setSubjectFilter(next);
    if (next !== 'Tất cả') {
      const current = SIMULATORS.find((s) => s.id === activeSimId);
      if (current && current.subject !== next) {
        const firstInSubject = SIMULATORS.find((s) => s.subject === next);
        if (firstInSubject) setActiveSimId(firstInSubject.id);
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Lab Selector Strip */}
      <section
        aria-label="Chọn bài mô phỏng khoa học B00"
        className="nb-card-sm p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow mb-0.5">THÍ NGHIỆM TRỰC QUAN</div>
            <h1 className="font-display font-bold text-base sm:text-lg tracking-tight">
              Phòng <mark className="mark-yellow">Mô Phỏng</mark> Khoa Học B00
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              {SIMULATORS.length} mô phỏng Toán, Hóa, Sinh lớp 12, mỗi bài kèm bẫy đề thi liên quan
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Lọc mô phỏng theo môn"
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBJECT_FILTERS.map((flt) => {
              const active = subjectFilter === flt;
              return (
                <button
                  key={flt}
                  type="button"
                  data-subject={flt}
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleFilterChange(flt)}
                  className={`nb-btn px-3 py-1.5 text-xs whitespace-nowrap shrink-0 ${
                    active ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  {flt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Numbered Lab Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {visibleSims.map((sim) => {
            const active = sim.id === activeSimId;
            return (
              <button
                key={sim.id}
                type="button"
                onClick={() => setActiveSimId(sim.id)}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'bg-selected text-ink border-primary'
                    : 'surface-soft border-line hover:border-line-strong text-ink'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-2xs font-mono tabular-nums">
                  <span className={active ? 'text-ink font-bold' : 'text-primary-ink font-bold'}>
                    {String(sim.order).padStart(2, '0')}
                  </span>
                  <SubjectBadge subject={sim.subject} />
                </div>
                <div className="font-display font-bold text-xs leading-snug">
                  {sim.shortTitle}
                </div>
                <div
                  className={`text-2xs leading-snug line-clamp-2 ${
                    active ? 'text-ink' : 'text-ink-muted'
                  }`}
                >
                  {sim.subtitle}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Simulator Canvas */}
      <section aria-live="polite">
        {activeSimId === 'chem_electro' && (
          <ChemElectroSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        {activeSimId === 'chem_titration' && (
          <ChemTitrationSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        {activeSimId === 'chem_lechatelier' && (
          <ChemLeChatelierSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        {activeSimId === 'math_cubic' && (
          <MathCubicSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        {activeSimId === 'math_bayes' && (
          <MathBayesSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        {activeSimId === 'bio_molecular' && (
          <BioMolecularSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        {activeSimId === 'bio_physio' && (
          <BioPhysioSim onOpenFormulaHint={onOpenFormulaHint} />
        )}
        <Suspense
          fallback={
            <p className="nb-card-sm p-6 text-sm text-ink-muted">Đang tải mô hình 3D...</p>
          }
        >
          {activeSimId === 'math_oxyz3d' && (
            <MathOxyz3DSim onOpenFormulaHint={onOpenFormulaHint} />
          )}
          {activeSimId === 'chem_vsepr_electro' && (
            <ChemVseprElectroSim onOpenFormulaHint={onOpenFormulaHint} />
          )}
          {activeSimId === 'bio_mutation' && (
            <BioMutationSim onOpenFormulaHint={onOpenFormulaHint} />
          )}
        </Suspense>
      </section>
    </div>
  );
};
