import type { LanguageCode, ProductCategory } from '../types';

export interface Translations {
  langName: string;
  brandTag: string;
  nav: {
    shop: string;
    story: string;
    track: string;
    faq: string;
    account: string;
    staff: string;
    admin: string;
    signIn: string;
    bag: string;
  };
  theme: {
    light: string;
    dark: string;
    switchToDark: string;
    switchToLight: string;
  };
  auth: {
    eyebrow: string;
    headline: string;
    subhead: string;
    signupTitle: string;
    signupSub: string;
    userLoginTitle: string;
    staffLoginTitle: string;
    adminLoginTitle: string;
    adminSetupTitle: string;
    alreadyHaveAccount: string;
    loginLink: string;
    needAccount: string;
    signupLink: string;
    alreadyStaff: string;
    staffLoginLink: string;
    alreadyAdmin: string;
    adminLoginLink: string;
    fullName: string;
    email: string;
    phone: string;
    password: string;
    confirmPassword: string;
    createAccountBtn: string;
    signInUserBtn: string;
    signInStaffBtn: string;
    signInAdminBtn: string;
    createAdminBtn: string;
    verifyTitle: string;
    verifyBtn: string;
    resendCode: string;
    signingIn: string;
    creating: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    subtitle: string;
    exploreCta: string;
    storyCta: string;
    metaLine: string;
    cardTitle: string;
    cardSub: string;
    since: string;
  };
  catalog: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    retailMode: string;
    wholesaleMode: string;
    wholesaleBannerTitle: string;
    wholesaleBannerDesc: string;
    inStock: string;
    lowStock: string;
    soldOut: string;
    addToBag: string;
    added: string;
    perPiece: string;
    items: string;
    item: string;
    noMatches: string;
    noMatchesSub: string;
    showAll: string;
    categories: Record<ProductCategory | 'all', string>;
    quickQty: string;
    save: string;
    off: string;
  };
  reviews: {
    liveTitle: string;
    liveSub: string;
    liveBadge: string;
    noReviewsYet: string;
    writeReview: string;
    ratingLabel: string;
    commentPlaceholder: string;
    submitReview: string;
    verifiedBuyer: string;
    deleteReview: string;
    sectionTitle: string;
    reviewCount: string;
  };
  cart: {
    yourBag: string;
    checkout: string;
    confirmed: string;
    emptyTitle: string;
    emptySub: string;
    browse: string;
    freeShipRemaining: string;
    freeShipQualified: string;
    retailSubtotal: string;
    wholesaleDiscount: string;
    subtotal: string;
    shipping: string;
    free: string;
    total: string;
    clear: string;
    proceed: string;
    placeOrder: string;
    cod: string;
    codSub: string;
    online: string;
    onlineSub: string;
    bulkBadge: string;
  };
  admin: {
    title: string;
    lowStockAlert: string;
    outOfStockAlert: string;
    exportCsv: string;
    restock50: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, Translations> = {
  en: {
    langName: 'English',
    brandTag: 'Founded 1994 · Kolkata & Hooghly',
    nav: {
      shop: 'Shop',
      story: 'Our Story',
      track: 'Track Order',
      faq: 'FAQ',
      account: 'Account',
      staff: 'Staff Desk',
      admin: 'Admin',
      signIn: 'Sign in',
      bag: 'Bag',
    },
    theme: {
      light: 'Light',
      dark: 'Dark',
      switchToDark: 'Switch to dark theme',
      switchToLight: 'Switch to light theme',
    },
    auth: {
      eyebrow: "Welcome to Bandana's® Agarbatti",
      headline: 'Create your account to enter the store',
      subhead: 'Sign up as a new customer, or choose an existing account login below.',
      signupTitle: 'User Sign Up',
      signupSub: 'New here? Create your free customer account in seconds.',
      userLoginTitle: 'User Login',
      staffLoginTitle: 'Staff Login',
      adminLoginTitle: 'Admin Login',
      adminSetupTitle: 'First-time Admin Setup',
      alreadyHaveAccount: 'Already have an account?',
      loginLink: 'Login',
      needAccount: 'New customer?',
      signupLink: 'Sign up',
      alreadyStaff: 'Already a staff member?',
      staffLoginLink: 'Staff Login',
      alreadyAdmin: 'Already an admin?',
      adminLoginLink: 'Admin Login',
      fullName: 'Full name',
      email: 'Email address',
      phone: 'Phone number',
      password: 'Password',
      confirmPassword: 'Confirm password',
      createAccountBtn: 'Sign up as User',
      signInUserBtn: 'Login as User',
      signInStaffBtn: 'Login as Staff',
      signInAdminBtn: 'Login as Admin',
      createAdminBtn: 'Create Admin Account',
      verifyTitle: 'Verify your account',
      verifyBtn: 'Verify & Enter Store',
      resendCode: 'Resend code',
      signingIn: 'Signing in…',
      creating: 'Creating account…',
    },
    hero: {
      eyebrow: 'Founded 1994 · 8/2 Sarkar Para Lane, Bhadreswar, Hooghly · Near Malgudam',
      title: 'A fragrance for every devotional moment.',
      subtitle:
        "Hand-selected agarbatti, pure dhuno, dhoop, and everyday puja essentials from Bandana's® — founded by Madan Mohan Ghatak.",
      exploreCta: 'Explore collection',
      storyCta: 'Read our story',
      metaLine: 'Delivery within 48 hours · Cash on delivery only · Free shipping on all orders',
      cardTitle: 'Evening Arati',
      cardSub: 'Traditional brass ritual & agarbatti',
      since: 'Since 1994',
    },
    catalog: {
      title: 'The Catalogue',
      subtitle: 'Sold directly per piece (পার পিস) at honest fixed prices.',
      searchPlaceholder: 'Search fragrance…',
      retailMode: 'Retail (Per piece)',
      wholesaleMode: 'Wholesale / Bulk',
      wholesaleBannerTitle: 'Per-Piece & Dukan USP Pricing',
      wholesaleBannerDesc: 'Direct per-piece pricing · Cash on delivery only · Free shipping on all orders',
      inStock: 'In stock',
      lowStock: 'Low stock',
      soldOut: 'Sold out',
      addToBag: 'Add to bag',
      added: 'Added',
      perPiece: 'per piece',
      items: 'items',
      item: 'item',
      noMatches: 'No matching fragrances found',
      noMatchesSub: 'Try another keyword or show the full catalogue.',
      showAll: 'Show all products',
      categories: {
        all: 'All',
        agarbatti: 'Agarbatti',
        dhoop: 'Dhoop',
        dhuno: 'Dhuno',
        puja: 'Puja',
        combo: 'Combo Packs',
      },
      quickQty: 'Bulk pack',
      save: 'Save',
      off: 'off',
    },
    reviews: {
      liveTitle: 'Live Customer Reviews',
      liveSub: 'Verified ratings and feedback updating in real time across the store.',
      liveBadge: 'Live',
      noReviewsYet: 'Be the first to review a fragrance.',
      writeReview: 'Write a review',
      ratingLabel: 'Your rating',
      commentPlaceholder: 'Share how the fragrance, burn time, or pack quality felt…',
      submitReview: 'Post review',
      verifiedBuyer: 'Verified buyer',
      deleteReview: 'Delete',
      sectionTitle: 'Customer Reviews',
      reviewCount: 'reviews',
    },
    cart: {
      yourBag: 'Your Bag',
      checkout: 'Checkout',
      confirmed: 'Order Confirmed',
      emptyTitle: 'Your bag is empty',
      emptySub: 'Explore agarbatti, dhoop, dhuno, and puja packs to begin.',
      browse: 'Browse collection',
      freeShipRemaining: 'Free shipping on all orders',
      freeShipQualified: 'Free shipping on all orders',
      retailSubtotal: 'Retail subtotal',
      wholesaleDiscount: 'Wholesale bulk discount',
      subtotal: 'Subtotal',
      shipping: 'Shipping',
      free: 'Free',
      total: 'Total',
      clear: 'Clear',
      proceed: 'Proceed to checkout',
      placeOrder: 'Place order',
      cod: 'Cash on Delivery (Default)',
      codSub: 'Pay in cash when your order arrives at your doorstep.',
      online: 'Online payment (Unavailable)',
      onlineSub: 'Online payment is disabled. Please use Cash on Delivery only.',
      bulkBadge: 'Retail',
    },
    admin: {
      title: 'Store Administration',
      lowStockAlert: 'Low stock alert',
      outOfStockAlert: 'Out of stock',
      exportCsv: 'Export Sales CSV',
      restock50: '+50 stock',
    },
  },
  bn: {
    langName: 'বাংলা',
    brandTag: 'প্রতিষ্ঠিত ১৯৯৪ · কলকাতা ও হুগলি',
    nav: {
      shop: 'দোকান',
      story: 'আমাদের গল্প',
      track: 'অর্ডার ট্র্যাক',
      faq: 'প্রশ্নোত্তর',
      account: 'অ্যাকাউন্ট',
      staff: 'স্টাফ ডেস্ক',
      admin: 'অ্যাডমিন',
      signIn: 'সাইন ইন',
      bag: 'ব্যাগ',
    },
    theme: {
      light: 'লাইট',
      dark: 'ডার্ক',
      switchToDark: 'ডার্ক থিমে যান',
      switchToLight: 'লাইট থিমে যান',
    },
    auth: {
      eyebrow: "Bandana's® আগরবাতিতে স্বাগতম",
      headline: 'দোকানে প্রবেশ করতে অ্যাকাউন্ট তৈরি করুন',
      subhead: 'নতুন গ্রাহক হিসেবে সাইন আপ করুন, অথবা নিচে পুরোনো অ্যাকাউন্টে লগইন করুন।',
      signupTitle: 'ইউজার সাইন আপ',
      signupSub: 'নতুন? কয়েক সেকেন্ডে আপনার গ্রাহক অ্যাকাউন্ট তৈরি করুন।',
      userLoginTitle: 'ইউজার লগইন',
      staffLoginTitle: 'স্টাফ লগইন',
      adminLoginTitle: 'অ্যাডমিন লগইন',
      adminSetupTitle: 'প্রথমবার অ্যাডমিন সেটআপ',
      alreadyHaveAccount: 'আগে থেকেই অ্যাকাউন্ট আছে?',
      loginLink: 'লগইন',
      needAccount: 'নতুন গ্রাহক?',
      signupLink: 'সাইন আপ',
      alreadyStaff: 'আগে থেকেই স্টাফ?',
      staffLoginLink: 'স্টাফ লগইন',
      alreadyAdmin: 'আগে থেকেই অ্যাডমিন?',
      adminLoginLink: 'অ্যাডমিন লগইন',
      fullName: 'পুরো নাম',
      email: 'ইমেইল ঠিকানা',
      phone: 'ফোন নম্বর',
      password: 'পাসওয়ার্ড',
      confirmPassword: 'পাসওয়ার্ড নিশ্চিত করুন',
      createAccountBtn: 'ইউজার হিসেবে সাইন আপ করুন',
      signInUserBtn: 'ইউজার লগইন',
      signInStaffBtn: 'স্টাফ লগইন',
      signInAdminBtn: 'অ্যাডমিন লগইন',
      createAdminBtn: 'অ্যাডমিন অ্যাকাউন্ট তৈরি করুন',
      verifyTitle: 'অ্যাকাউন্ট ভেরিফাই করুন',
      verifyBtn: 'ভেরিফাই করে প্রবেশ করুন',
      resendCode: 'নতুন কোড নিন',
      signingIn: 'লগইন হচ্ছে…',
      creating: 'তৈরি হচ্ছে…',
    },
    hero: {
      eyebrow: 'প্রতিষ্ঠিত ১৯৯৪ · ৮/২ সরকার পাড়া লেন, ভদ্রেশ্বর, হুগলি · মালগুদামের কাছে',
      title: 'প্রতিটি পবিত্র মুহূর্তের জন্য সুগন্ধ।',
      subtitle:
        "মদন মোহন ঘটক প্রতিষ্ঠিত Bandana's®-এর বাছাই করা আগরবাতি, ধুনো, ধূপ ও প্রতিদিনের পূজার সামগ্রী।",
      exploreCta: 'সংগ্রহ দেখুন',
      storyCta: 'আমাদের গল্প পড়ুন',
      metaLine: '৪৮ ঘণ্টার মধ্যে ডেলিভারি · শুধুমাত্র ক্যাশ অন ডেলিভারি · সব অর্ডারে ফ্রি ডেলিভারি',
      cardTitle: 'সন্ধ্যা আরতি',
      cardSub: 'ঐতিহ্যবাহী পিতলের আরতি ও আগরবাতি',
      since: '১৯৯৪ থেকে',
    },
    catalog: {
      title: 'আমাদের পণ্য তালিকা',
      subtitle: 'প্রতিটি মাল পার পিস হিসেবে নির্ধারিত দামে বিক্রি হয়।',
      searchPlaceholder: 'সুগন্ধ খুঁজুন…',
      retailMode: 'খুচরো (পার পিস)',
      wholesaleMode: 'পাইকারি / বাল্ক',
      wholesaleBannerTitle: 'পার পিস ও দোকান USP মূল্য',
      wholesaleBannerDesc: 'সরাসরি পার পিস মূল্য · শুধুমাত্র ক্যাশ অন ডেলিভারি · সব অর্ডারে ফ্রি ডেলিভারি',
      inStock: 'স্টকে আছে',
      lowStock: 'কম স্টক',
      soldOut: 'স্টক শেষ',
      addToBag: 'ব্যাগে যোগ করুন',
      added: 'যোগ হয়েছে',
      perPiece: 'পার পিস',
      items: 'টি পণ্য',
      item: 'টি পণ্য',
      noMatches: 'কোনো পণ্য পাওয়া যায়নি',
      noMatchesSub: 'অন্য নাম দিয়ে খুঁজুন বা সব পণ্য দেখুন।',
      showAll: 'সব পণ্য দেখুন',
      categories: {
        all: 'সব',
        agarbatti: 'আগরবাতি',
        dhoop: 'ধূপ',
        dhuno: 'ধুনো',
        puja: 'পূজা',
        combo: 'কম্বো প্যাক',
      },
      quickQty: 'বাল্ক প্যাক',
      save: 'ছাড়',
      off: 'ছাড়',
    },
    reviews: {
      liveTitle: 'লাইভ গ্রাহক রিভিউ',
      liveSub: 'গ্রাহকদের আসল মতামত ও রেটিং সরাসরি আপডেট হয়।',
      liveBadge: 'লাইভ',
      noReviewsYet: 'প্রথম রিভিউটি আপনিই দিন।',
      writeReview: 'রিভিউ লিখুন',
      ratingLabel: 'আপনার রেটিং',
      commentPlaceholder: 'সুগন্ধ, জ্বলার সময় বা প্যাকেটের মান কেমন লাগলো লিখুন…',
      submitReview: 'রিভিউ পোস্ট করুন',
      verifiedBuyer: 'ভেরিফায়েড ক্রেতা',
      deleteReview: 'মুছুন',
      sectionTitle: 'গ্রাহক রিভিউ',
      reviewCount: 'টি রিভিউ',
    },
    cart: {
      yourBag: 'আপনার ব্যাগ',
      checkout: 'চেকআউট',
      confirmed: 'অর্ডার নিশ্চিত হয়েছে',
      emptyTitle: 'আপনার ব্যাগ খালি',
      emptySub: 'অর্ডার করতে আগরবাতি, ধূপ, ধুনো বা পূজার প্যাক বেছে নিন।',
      browse: 'সংগ্রহ দেখুন',
      freeShipRemaining: 'সব অর্ডারে ফ্রি ডেলিভারি',
      freeShipQualified: 'সব অর্ডারে ফ্রি ডেলিভারি',
      retailSubtotal: 'খুচরো মোট',
      wholesaleDiscount: 'পাইকারি ছাড়',
      subtotal: 'সাবটোটাল',
      shipping: 'ডেলিভারি চার্জ',
      free: 'ফ্রি',
      total: 'মোট',
      clear: 'খালি করুন',
      proceed: 'চেকআউটে যান',
      placeOrder: 'অর্ডার করুন',
      cod: 'ক্যাশ অন ডেলিভারি (ডিফল্ট)',
      codSub: 'মাল হাতে পেয়ে নগদ টাকা দিন।',
      online: 'অনলাইন পেমেন্ট (বন্ধ)',
      onlineSub: 'অনলাইন পেমেন্ট এখন বন্ধ আছে। শুধুমাত্র ক্যাশ অন ডেলিভারি ব্যবহার করুন।',
      bulkBadge: 'খুচরো',
    },
    admin: {
      title: 'স্টোর অ্যাডমিনিস্ট্রেশন',
      lowStockAlert: 'কম স্টক অ্যালার্ট',
      outOfStockAlert: 'স্টক শেষ',
      exportCsv: 'সেলস CSV ডাউনলোড',
      restock50: '+৫০ স্টক',
    },
  },
  hi: {
    langName: 'हिन्दी',
    brandTag: 'स्थापित 1994 · कोलकाता और हुगली',
    nav: {
      shop: 'दुकान',
      story: 'हमारी कहानी',
      track: 'ऑर्डर ट्रैक',
      faq: 'सवाल-जवाब',
      account: 'खाता',
      staff: 'स्टाफ डेस्क',
      admin: 'एडमिन',
      signIn: 'साइन इन',
      bag: 'बैग',
    },
    theme: {
      light: 'लाइट',
      dark: 'डार्क',
      switchToDark: 'डार्क थीम पर जाएँ',
      switchToLight: 'लाइट थीम पर जाएँ',
    },
    auth: {
      eyebrow: "Bandana's® अगरबत्ती में आपका स्वागत है",
      headline: 'स्टोर में प्रवेश के लिए अपना खाता बनाएँ',
      subhead: 'नए ग्राहक के रूप में साइन अप करें, या नीचे अपने मौजूदा खाते से लॉग इन करें।',
      signupTitle: 'यूज़र साइन अप',
      signupSub: 'नए हैं? कुछ सेकंड में अपना मुफ़्त ग्राहक खाता बनाएँ।',
      userLoginTitle: 'यूज़र लॉग इन',
      staffLoginTitle: 'स्टाफ लॉग इन',
      adminLoginTitle: 'एडमिन लॉग इन',
      adminSetupTitle: 'पहली बार एडमिन सेटअप',
      alreadyHaveAccount: 'पहले से खाता है?',
      loginLink: 'लॉग इन',
      needAccount: 'नए ग्राहक?',
      signupLink: 'साइन अप',
      alreadyStaff: 'पहले से स्टाफ हैं?',
      staffLoginLink: 'स्टाफ लॉग इन',
      alreadyAdmin: 'पहले से एडमिन हैं?',
      adminLoginLink: 'एडमिन लॉग इन',
      fullName: 'पूरा नाम',
      email: 'ईमेल पता',
      phone: 'फ़ोन नंबर',
      password: 'पासवर्ड',
      confirmPassword: 'पासवर्ड की पुष्टि करें',
      createAccountBtn: 'यूज़र साइन अप करें',
      signInUserBtn: 'यूज़र लॉग इन',
      signInStaffBtn: 'स्टाफ लॉग इन',
      signInAdminBtn: 'एडमिन लॉग इन',
      createAdminBtn: 'एडमिन खाता बनाएँ',
      verifyTitle: 'खाता सत्यापित करें',
      verifyBtn: 'सत्यापित करें और आगे बढ़ें',
      resendCode: 'नया कोड भेजें',
      signingIn: 'लॉग इन हो रहा है…',
      creating: 'खाता बन रहा है…',
    },
    hero: {
      eyebrow: 'स्थापित 1994 · 8/2 सरकार पाड़ा लेन, भद्रेश्वर, हुगली · मालगुदाम के पास',
      title: 'हर पावन पल के लिए दिव्य सुगंध।',
      subtitle:
        "मदन मोहन घटक द्वारा स्थापित Bandana's® की अगरबत्ती, धूप, धुनो और रोज़मर्रा की पूजा सामग्री।",
      exploreCta: 'संग्रह देखें',
      storyCta: 'हमारी कहानी पढ़ें',
      metaLine: '48 घंटे में डिलीवरी · केवल कैश ऑन डिलीवरी · सभी ऑर्डर पर मुफ़्त शिपिंग',
      cardTitle: 'संध्या आरती',
      cardSub: 'पारंपरिक पीतल आरती और अगरबत्ती',
      since: '1994 से',
    },
    catalog: {
      title: 'हमारी उत्पाद सूची',
      subtitle: 'हर पैक सीधे प्रति पीस निर्धारित कीमत में उपलब्ध है।',
      searchPlaceholder: 'सुगंध खोजें…',
      retailMode: 'खुदरा (प्रति पीस)',
      wholesaleMode: 'थोक / बल्क',
      wholesaleBannerTitle: 'प्रति पीस व दुकान USP मूल्य',
      wholesaleBannerDesc: 'सीधा प्रति पीस मूल्य · केवल कैश ऑन डिलीवरी · सभी ऑर्डर पर मुफ़्त शिपिंग',
      inStock: 'उपलब्ध',
      lowStock: 'कम स्टॉक',
      soldOut: 'स्टॉक समाप्त',
      addToBag: 'बैग में जोड़ें',
      added: 'जोड़ा गया',
      perPiece: 'प्रति पीस',
      items: 'उत्पाद',
      item: 'उत्पाद',
      noMatches: 'कोई मिलती सुगंध नहीं मिली',
      noMatchesSub: 'कोई दूसरा शब्द खोजें या सभी उत्पाद देखें।',
      showAll: 'सभी उत्पाद दिखाएँ',
      categories: {
        all: 'सभी',
        agarbatti: 'अगरबत्ती',
        dhoop: 'धूप',
        dhuno: 'धुनो',
        puja: 'पूजा',
        combo: 'कॉम्बो पैक',
      },
      quickQty: 'बल्क पैक',
      save: 'बचत',
      off: 'छूट',
    },
    reviews: {
      liveTitle: 'लाइव ग्राहक समीक्षाएँ',
      liveSub: 'सत्यापित रेटिंग और प्रतिक्रिया वास्तविक समय में अपडेट होती है।',
      liveBadge: 'लाइव',
      noReviewsYet: 'पहली समीक्षा लिखें।',
      writeReview: 'समीक्षा लिखें',
      ratingLabel: 'आपकी रेटिंग',
      commentPlaceholder: 'सुगंध, जलने के समय या पैक गुणवत्ता के बारे में लिखें…',
      submitReview: 'समीक्षा पोस्ट करें',
      verifiedBuyer: 'सत्यापित खरीदार',
      deleteReview: 'हटाएँ',
      sectionTitle: 'ग्राहक समीक्षाएँ',
      reviewCount: 'समीक्षाएँ',
    },
    cart: {
      yourBag: 'आपका बैग',
      checkout: 'चेकआउट',
      confirmed: 'ऑर्डर कन्फ़र्म हुआ',
      emptyTitle: 'आपका बैग खाली है',
      emptySub: 'शुरू करने के लिए अगरबत्ती, धूप, धुनो या पूजा पैक चुनें।',
      browse: 'संग्रह देखें',
      freeShipRemaining: 'सभी ऑर्डर पर मुफ़्त शिपिंग',
      freeShipQualified: 'सभी ऑर्डर पर मुफ़्त शिपिंग',
      retailSubtotal: 'खुदरा उप-योग',
      wholesaleDiscount: 'थोक बल्क छूट',
      subtotal: 'उप-योग',
      shipping: 'शिपिंग',
      free: 'मुफ़्त',
      total: 'कुल राशि',
      clear: 'खाली करें',
      proceed: 'चेकआउट पर जाएँ',
      placeOrder: 'ऑर्डर दें',
      cod: 'कैश ऑन डिलीवरी (डिफ़ॉल्ट)',
      codSub: 'ऑर्डर मिलने पर नकद भुगतान करें।',
      online: 'ऑनलाइन भुगतान (उपलब्ध नहीं)',
      onlineSub: 'ऑनलाइन भुगतान बंद है। कृपया केवल कैश ऑन डिलीवरी चुनें।',
      bulkBadge: 'खुदरा',
    },
    admin: {
      title: 'स्टोर एडमिनिस्ट्रेशन',
      lowStockAlert: 'कम स्टॉक अलर्ट',
      outOfStockAlert: 'स्टॉक समाप्त',
      exportCsv: 'सेल्स CSV डाउनलोड',
      restock50: '+50 स्टॉक',
    },
  },
};
