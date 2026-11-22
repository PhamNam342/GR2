import { Fragment } from 'react';
import { Check } from 'lucide-react';

const STEPS = ['Thông tin Trip', 'Nhập dữ liệu', 'Xem lại và tạo'];

/** Thanh bước dùng chung cho các trang Tạo Trip (Figma: component Stepper) */
export default function Stepper({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="create-trip-stepper" aria-label="Các bước tạo Trip">
      {STEPS.map((label, i) => {
        const step = i + 1;
        const state = step < current ? 'done' : step === current ? 'active' : 'inactive';
        return (
          <Fragment key={label}>
            {i > 0 && (
              <li aria-hidden="true" className="stepper-item">
                <span className={`stepper-line ${step <= current ? 'stepper-line-done' : ''}`} />
              </li>
            )}
            <li className="stepper-item">
              <span
                className={`stepper-step stepper-step-${state}`}
                aria-current={state === 'active' ? 'step' : undefined}
              >
                <span className="stepper-circle">
                  {state === 'done' ? <Check size={15} strokeWidth={3} /> : step}
                </span>
                <span className="stepper-text">
                  <span className="stepper-kicker">Bước {step}</span>
                  <span className="stepper-label">{label}</span>
                </span>
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
