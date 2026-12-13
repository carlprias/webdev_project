export const SEX_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }];
export const labelFor = (options, value) => options.find((o) => o.value === value)?.label || value;
