export const ADMISSION_TERMS_AND_CONDITIONS = [
  '1. Admission is provisional until the parent/guardian verifies all inquiry/registration details and accepts these Terms & Conditions.',
  '2. Course fees paid are non-refundable and non-transferable under any circumstances once the batch commences.',
  '3. Minimum 85% attendance in lectures and weekly/monthly tests is mandatory for academic progression and performance reporting.',
  '4. All core academic & contact records (Name, Batch, Campus, Parent Mobile Numbers, Fee Structure) are strictly read-only on the student portal and can only be modified by Academy Management.',
  '5. Any fee concession/discount is subject to final Superadmin approval and timely payment of remaining installments as per the agreed schedule.',
  '6. Parents consent to receive official SMS, WhatsApp, and in-app notifications regarding attendance, lecture schedules, cancellations, exam results, and fee updates on both Father and Mother mobile numbers.',
  '7. Students must adhere to Shubham Academy\'s code of conduct, RFID gate discipline, and campus rules at all times.'
];

const DEFAULT_PUBLIC_APP_URL = 'https://shubham-academy-project.vercel.app';

export const getAdmissionConfirmUrl = (tokenOrId) => {
  const envBase = (import.meta?.env?.VITE_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isLocalOrigin = !origin || /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(origin);
  const baseUrl = envBase || (isLocalOrigin ? DEFAULT_PUBLIC_APP_URL : origin);
  return `${baseUrl}/confirm-admission/${encodeURIComponent(tokenOrId || '')}`;
};

export const buildAdmissionConfirmationMessage = (studentData = {}, parentLabel = 'Parent', isWhatsApp = true) => {
  const name = studentData.full_name || studentData.fullName || studentData.name || 'Student';
  const roll = studentData.student_id || studentData.rollNumber || 'Pending';
  const email = studentData.email || '-';
  const studentMobile = studentData.mobile_number || studentData.mobileNumber || studentData.phone || '-';
  const fatherMobile = studentData.father_mobile || studentData.fatherPhone || studentData.parent_mobile || '-';
  const motherMobile = studentData.mother_mobile || studentData.motherPhone || '-';
  const branch = studentData.branch || 'Tarabai Park';
  const program = studentData.admission_type || studentData.admissionType || '11th Standard Only';
  const standard = studentData.standard || '11th Science';
  const batch = studentData.academic_batch || studentData.academicBatch || studentData.batch || '-';
  const session = studentData.session || 'Morning';
  const origFees = Number(studentData.original_fees ?? studentData.originalFees ?? studentData.total_fees ?? 0);
  const discAmt = Number(studentData.discount_amount ?? studentData.discountAmount ?? 0);
  const netFees = Number(studentData.total_fees ?? studentData.totalFees ?? Math.max(0, origFees - discAmt));
  const paidFees = Number(studentData.paid_fees ?? studentData.paidFees ?? 0);
  const remFees = Number(studentData.remaining_fees ?? studentData.remainingFees ?? Math.max(0, netFees - paidFees));
  const token = studentData.admission_confirmation_token || studentData.student_id || studentData.id || '';
  const confirmUrl = getAdmissionConfirmUrl(token);

  if (isWhatsApp) {
    const rawAdmDate = studentData.admission_date || studentData.admissionDate || new Date();
    const admDateObj = new Date(rawAdmDate);
    const admDateStr = Number.isNaN(admDateObj.getTime())
      ? new Date().toLocaleDateString('en-GB')
      : admDateObj.toLocaleDateString('en-GB');
    const addressVal = studentData.address || 'कोल्हापूर';
    const parentNameVal = studentData.parent_name || studentData.parentName || studentData.father_name || studentData.fatherName || `${parentLabel}`;
    const parentMobileDisplay = (parentLabel === 'Mother' ? motherMobile : fatherMobile) || fatherMobile || motherMobile || studentMobile || '-';
    const stdLow = `${standard} ${batch} ${program}`.toLowerCase();
    const isTwoYear = stdLow.includes('two') || stdLow.includes('2-year') || stdLow.includes('11th + 12th') || stdLow.includes('integrated');
    const is12th = stdLow.includes('12');
    const subj11 = (isTwoYear || !is12th) ? (batch || standard || 'Science') : 'लागू नाही';
    const subj12 = (isTwoYear || is12th) ? (batch || standard || 'Science') : 'लागू नाही';
    const cetVal = (studentData.cet_opted === false || studentData.cetOpted === false) ? 'नाही' : 'होय';
    const pdcVal = studentData.pdc_details || studentData.pdcDetails || studentData.cheque_details || 'नाही';
    const consentStatus = (studentData.admission_confirmation_status || '').toUpperCase() === 'CONFIRMED' ? 'मान्य' : 'प्रलंबित';
    const branchMarathi = String(branch).toLowerCase().includes('mangal')
      ? 'मंगळवार पेठ, कोल्हापूर'
      : String(branch).toLowerCase().includes('tarabai')
        ? 'ताराबाई पार्क, कोल्हापूर'
        : `${branch}, कोल्हापूर`;

    const booksTotal = Number(studentData.books_fee_total ?? studentData.booksFeeTotal ?? studentData.books_fee_paid ?? studentData.booksFeePaid ?? 0);
    const booksPaid = Number(studentData.books_fee_paid ?? studentData.booksFeePaid ?? 0);
    const booksRem = Number(studentData.books_fee_remaining ?? studentData.booksFeeRemaining ?? Math.max(0, booksTotal - booksPaid));

    return (
      `🙏 शुभम क्लासेस – The Path of Success\n\n` +
      `नमस्कार पालक/विद्यार्थी,\n\n` +
      `प्रवेश चौकशी/नोंदणीबद्दल धन्यवाद! आपल्या फॉर्ममधील माहिती:\n\n` +
      `📋 विद्यार्थ्यांची माहिती\n` +
      `प्रवेश दिनांक: ${admDateStr}\n` +
      `नाव: ${name}\n` +
      `पत्ता: ${addressVal}\n` +
      `मोबाईल: ${studentMobile}\n` +
      `शाखा: ${branchMarathi}\n\n` +
      `📚 निवडलेले कोर्स\n` +
      `11 वी: ${subj11} | 12 वी: ${subj12}\n` +
      `CET: ${cetVal}\n\n` +
      `💰 फी तपशील (Tuition Fee)\n` +
      `एकूण फी: ₹${netFees.toLocaleString('en-IN')}\n` +
      `भरलेली फी: ₹${paidFees.toLocaleString('en-IN')}\n` +
      `बाकी फी: ₹${remFees.toLocaleString('en-IN')}\n` +
      (booksTotal > 0 || booksPaid > 0
        ? `\n📚 पुस्तकांची फी (Abhishek Traders - स्वतंत्र)\n` +
          `एकूण पुस्तक फी: ₹${booksTotal.toLocaleString('en-IN')}\n` +
          `भरलेली पुस्तक फी: ₹${booksPaid.toLocaleString('en-IN')}\n` +
          `बाकी पुस्तक फी: ₹${booksRem.toLocaleString('en-IN')}\n`
        : '') +
      `\n📝 P.D.C./चेक तपशील: ${pdcVal}\n\n` +
      `📌 नियम व अटी:\n\n` +
      `1. एकदा घेतलेला प्रवेश रद्द होणार नाही.\n` +
      `2. भरलेली फी परत मिळणार नाही.\n` +
      `3. मुदतीत फी भरणे बंधनकारक आहे.\n` +
      `4. विद्यार्थ्यांनी क्लासचे सर्व नियम पाळणे आवश्यक आहे.\n\n` +
      `👨‍👩‍👧 पालकांची संमती\n` +
      `मी, ${parentNameVal}, माझ्या पाल्याच्या ${name} प्रवेशासाठी वरील सर्व नियम व अटी वाचून मान्य करीत आहे.\n\n` +
      `मोबाईल: ${parentMobileDisplay}\n` +
      `संमती: ${consentStatus}\n\n` +
      (confirmUrl ? `\nऑनलाइन संमती देण्यासाठी लिंक:\n${confirmUrl}\n\n` : '') +
      `धन्यवाद!\n` +
      `शुभम क्लासेस, कोल्हापूर\n` +
      `The Path of Success`
    );
  }

  return `Dear Parent (${parentLabel}), review admission details for ${name} (${roll}, ${standard} - ${batch}, ${branch}, Net Fee: ₹${netFees.toLocaleString()}, Paid: ₹${paidFees.toLocaleString()}, Bal: ₹${remFees.toLocaleString()}) & accept Terms & Conditions to confirm admission: ${confirmUrl} - Shubham Academy`;
};

// Separate WhatsApp / Receipt Message exclusively for Books Fee – Abhishek Traders
export const buildAbhishekTradersBooksMessage = (studentData = {}, parentLabel = 'Parent') => {
  const name = studentData.full_name || studentData.fullName || studentData.name || 'Student';
  const roll = studentData.student_id || studentData.rollNumber || '-';
  const branch = studentData.branch || 'Tarabai Park';
  const standard = studentData.standard || '11th Science';
  const batch = studentData.academic_batch || studentData.academicBatch || studentData.batch || '-';
  const inquiry = studentData.inquiry_details || {};
  const booksTotal = Number(inquiry.books_fee_total ?? studentData.books_fee_total ?? studentData.booksFeeTotal ?? inquiry.books_fee_paid ?? studentData.books_fee_paid ?? studentData.booksFeePaid ?? 0);
  const booksPaid = Number(inquiry.books_fee_paid ?? studentData.books_fee_paid ?? studentData.booksFeePaid ?? 0);
  const booksRem = Number(inquiry.books_fee_remaining ?? studentData.books_fee_remaining ?? studentData.booksFeeRemaining ?? Math.max(0, booksTotal - booksPaid));
  const receiptNo = studentData.books_receipt_number || studentData.booksReceiptNumber || '';
  const payMode = studentData.books_fee_payment_mode || studentData.booksFeePaymentMode || '';

  return (
    `📚 *Abhishek Traders — Books Fee Receipt / पुस्तकांची फी पावती*\n\n` +
    `Dear Parent (${parentLabel}),\n` +
    `Here are the separate *Books Fee* details supplied by *Abhishek Traders*:\n\n` +
    `👤 *Student Name:* ${name}\n` +
    `🆔 *Roll / Admission ID:* ${roll}\n` +
    `🏫 *Branch:* ${branch}\n` +
    `📘 *Standard / Batch:* ${standard} • ${batch}\n` +
    `🏪 *Books Supplier:* Abhishek Traders\n` +
    (receiptNo ? `🧾 *Books Receipt No:* ${receiptNo}\n` : '') +
    (payMode ? `💳 *Payment Mode:* ${payMode}\n` : '') +
    `\n💰 *Books Fee Breakdown:*\n` +
    `• Total Books Fee: *₹${booksTotal.toLocaleString('en-IN')}*\n` +
    `• Books Fee Paid: *₹${booksPaid.toLocaleString('en-IN')}*\n` +
    `• Books Fee Pending: *₹${booksRem.toLocaleString('en-IN')}*\n\n` +
    `_Note: Books fee is billed and accounted separately under Abhishek Traders._\n` +
    `Thank you!\n*Abhishek Traders / Shubham Academy*`
  );
};
