import { useState } from 'react';
import { EMBLEM_URL } from '../config';

/**
 * Vị trí huy hiệu Đội. Chỉ hiển thị FILE ẢNH CHUẨN do nhà trường cung cấp
 * (public/brand/huy-hieu-doi.png). Khi chưa có file, hiển thị ô giữ chỗ trung tính
 * – không tự vẽ, không mô phỏng huy hiệu.
 */
export function Emblem({ size = 40 }: { size?: number }) {
  const [ok, setOk] = useState(true);
  if (ok) return <img src={EMBLEM_URL} width={size} height={size} alt="Huy hiệu Đội" onError={() => setOk(false)} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  return (
    <div title="Chưa có file huy hiệu Đội chuẩn" style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-full border-2 border-dashed border-white/60 bg-white/10 text-[10px] font-bold text-white">
      LĐ
    </div>
  );
}
