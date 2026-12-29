export function formatMoney(kurus) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(kurus / 100);
}

export function formatCartCount(count) {
  return `${count} ürün`;
}

// Formats a Turkish phone number into "0 (5XX) XXX XXXX" with max 11 digits (always starting with 0)
export function formatPhoneNumber(rawValue) {
  let digits = String(rawValue ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('90') && digits.length > 10) {
    digits = '0' + digits.slice(2);
  }
  if (digits[0] !== '0') {
    digits = '0' + digits;
  }
  digits = digits.slice(0, 11);

  if (digits.length === 1) return '0';
  if (digits.length <= 4) return `0 (${digits.slice(1)}`;
  if (digits.length <= 7) return `0 (${digits.slice(1, 4)}) ${digits.slice(4)}`;
  return `0 (${digits.slice(1, 4)}) ${digits.slice(4, 7)} ${digits.slice(7, 11)}`;
}

export function bindPhoneFormatter(root = document) {
  const inputs = root.querySelectorAll('input[name="phone"], input[inputmode="tel"], input[type="tel"]');
  inputs.forEach(input => {
    if (input.dataset.phoneBound) return;
    input.dataset.phoneBound = '1';
    input.setAttribute('maxlength', '17');
    input.setAttribute('placeholder', '0 (5XX) XXX XXXX');
    if (input.value) {
      input.value = formatPhoneNumber(input.value);
    }
    input.addEventListener('input', e => {
      // Allow user to clear the field completely when pressing backspace on "0" or "0 ("
      if (e.inputType && e.inputType.startsWith('delete') && input.value.replace(/\D/g, '').length <= 1) {
        input.value = '';
        return;
      }
      const formatted = formatPhoneNumber(input.value);
      if (input.value !== formatted) {
        input.value = formatted;
      }
    });
  });
}
