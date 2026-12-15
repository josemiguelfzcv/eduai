import { assessmentGroup, isMaterialRole, materialRoles, materialTypes, type MaterialRole } from '../../lib/material-types'

const groups = ['Course materials', 'Exams and quizzes', 'Practice exams and quizzes'] as const

export function MaterialTypeSelect({
  id, label, value, onChange, className, disabled,
}: {
  id?: string
  label?: string
  value: MaterialRole
  onChange: (role: MaterialRole) => void
  className?: string
  disabled?: boolean
}) {
  return (
    <select
      id={id}
      aria-label={label}
      className={className}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        if (isMaterialRole(e.target.value)) onChange(e.target.value)
      }}
    >
      {groups.map((group) => (
        <optgroup key={group} label={group}>
          {materialRoles.filter((role) => (assessmentGroup(role) ?? 'Course materials') === group).map((role) => (
            <option key={role} value={role}>{materialTypes[role].label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
