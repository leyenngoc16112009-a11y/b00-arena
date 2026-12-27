import React from 'react';

/** Nhãn môn học dùng chung: màu lấy từ `data-subject` trong src/index.css. */
export const SubjectBadge: React.FC<{ subject: string; className?: string }> = ({
  subject,
  className = '',
}) => (
  <span data-subject={subject} className={`subject-badge ${className}`}>
    {subject}
  </span>
);
