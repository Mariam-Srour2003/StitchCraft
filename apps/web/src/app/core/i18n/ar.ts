/**
 * Arabic, keyed by the English text. Anything missing shows in English, so
 * screens can be translated one at a time. Craft names follow what Arab
 * crafters call them (خرز حراري for fuse beads, الرسم بالألماس for diamond
 * painting).
 */
export const AR: Readonly<Record<string, string>> = {
  // App shell and navigation
  'Skip to content': 'انتقل إلى المحتوى',
  'Main navigation': 'التنقل الرئيسي',
  Home: 'الرئيسية',
  Projects: 'المشاريع',
  Templates: 'القوالب',
  Gallery: 'المعرض',
  Challenges: 'التحديات',
  'Stitch-alongs': 'التطريز الجماعي',
  'My stash': 'مخزوني',
  'Shopping list': 'قائمة المشتريات',
  Calculators: 'الحاسبات',
  'DMC colors': 'ألوان DMC',
  'My palettes': 'لوحاتي اللونية',
  'My colours': 'ألواني',
  Help: 'المساعدة',
  Moderation: 'الإشراف',
  Settings: 'الإعدادات',
  'Sign out': 'تسجيل الخروج',
  'Sign in': 'تسجيل الدخول',
  'Create account': 'إنشاء حساب',

  // Sign in and register
  'Create an account': 'إنشاء حساب جديد',
  Email: 'البريد الإلكتروني',
  Password: 'كلمة المرور',
  Name: 'الاسم',
  'Signing in…': 'جارٍ تسجيل الدخول…',
  'Creating account…': 'جارٍ إنشاء الحساب…',
  'No account?': 'ليس لديك حساب؟',
  'Create one': 'أنشئ حسابًا',
  'Already have an account?': 'لديك حساب بالفعل؟',
  'Invalid email or password.': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  'Could not create an account with those details.': 'تعذّر إنشاء حساب بهذه البيانات.',

  // Home
  'Cross-stitch · Fuse beads · Diamond painting · Colour by number · Mosaics · Knitting · Crochet · Bracelets':
    'التطريز المتصالب · الخرز الحراري · الرسم بالألماس · التلوين بالأرقام · الفسيفساء · الحياكة · الكروشيه · الأساور',
  'Design it, chart it, make it.': 'صمّمه، حوّله إلى نقش، ثم اصنعه.',
  'Hobbygrid turns your ideas and photos into patterns you can really make, with thread and bead matching, printable charts, shopping lists and a progress tracker for when you sit down to make it.':
    'يحوّل Hobbygrid أفكارك وصورك إلى نقوش يمكنك صنعها فعلًا: مطابقة ألوان الخيوط والخرز، ومخططات للطباعة، وقوائم مشتريات، ومتابعة لتقدّمك أثناء العمل.',
  'Create a free account': 'أنشئ حسابًا مجانيًا',
  'Try the calculators': 'جرّب الحاسبات',
  'What you can do': 'ما يمكنك فعله',
  'Draw with paint, fill, shapes, mirror drawing and stitched lettering':
    'ارسم بالفرشاة والتعبئة والأشكال والرسم المتماثل والكتابة بالغرز',
  'Convert a photo into a pattern matched to real DMC thread colors':
    'حوّل صورة إلى نقش بألوان خيوط DMC حقيقية',
  'Start from ready-made templates: samplers, borders, hearts, mandalas':
    'ابدأ من قوالب جاهزة: عيّنات وحواف وقلوب وماندالا',
  'Export a printable PDF chart and a floss or drill shopping list':
    'صدّر مخططًا للطباعة بصيغة PDF وقائمة بالخيوط أو حبيبات الألماس',
  "Track what you've stitched and see what's left to buy from your thread stash":
    'تابع ما طرّزته واعرف ما بقي لتشتريه بعد احتساب مخزونك',
  'Chart your own designs with DMC threads, symbols and a printable PDF chart.':
    'ارسم تصاميمك بخيوط DMC ورموز واضحة ومخطط PDF للطباعة.',
  'Plan drill colors, see the sparkle preview and know how many bags to buy.':
    'خطّط ألوان الحبيبات وشاهد معاينة اللمعان واعرف كم كيسًا تحتاج.',
  'Pegboard layouts in Perler, Hama or Artkal colours, with a fused preview and real-size board pages.':
    'تصاميم على لوحات الأوتاد بألوان Perler وHama وArtkal، مع معاينة بعد الكيّ وصفحات بالحجم الحقيقي للوحات.',
  'Turn a photo into outlined, numbered regions - one number per area.':
    'حوّل صورة إلى مناطق محدّدة ومرقّمة، رقم لكل منطقة.',
  'Tiles, building bricks, puzzle cubes, sticky notes or rhinestones, with a map for every section.':
    'بلاط أو مكعبات بناء أو مكعبات ألغاز أو أوراق لاصقة أو أحجار لامعة، مع خريطة لكل قسم.',
  'Colourwork charts with written row-by-row instructions you can follow on your phone.':
    'مخططات ملوّنة مع تعليمات مكتوبة صفًا بصف يمكنك متابعتها من هاتفك.',
  'Knitting, crochet and bracelets': 'الحياكة والكروشيه والأساور',
  'Welcome back, {name}': 'أهلًا بعودتك يا {name}',
  'Pick up where you left off, or start something new.': 'تابع من حيث توقفت، أو ابدأ شيئًا جديدًا.',
  'New pattern': 'نقش جديد',
  'From a template': 'من قالب',
  'Loading your patterns…': 'جارٍ تحميل نقوشك…',
  "Couldn't load your patterns.": 'تعذّر تحميل نقوشك.',
  'Try again': 'حاول مجددًا',
  Patterns: 'النقوش',
  'Stitches done of {total}': 'غرزة منجزة من أصل {total}',
  'Stitching left (est.)': 'الوقت المتبقي (تقديري)',
  Finished: 'المكتملة',
  'Continue stitching': 'تابع العمل',
  'about {h}h left': 'بقي نحو {h} ساعة',
  Stitch: 'اعمل',
  View: 'عرض',
  Edit: 'تحرير',
  'Recent patterns': 'أحدث النقوش',
  'No patterns yet. Try one of these to get started:': 'لا توجد نقوش بعد. جرّب أحد هذه للبدء:',
  'Pick a template': 'اختر قالبًا',
  'Create a blank pattern': 'أنشئ نقشًا فارغًا',
  'Convert a photo': 'حوّل صورة',
  '{n} colors': '{n} لون',
  Shortcuts: 'اختصارات',
  'My thread stash': 'مخزون خيوطي',
  'Fabric & thread calculators': 'حاسبات القماش والخيوط',
  'How it works': 'كيف يعمل',

  // Crafts
  'Cross-stitch': 'التطريز المتصالب',
  'Paint by number': 'التلوين بالأرقام',
  'Diamond painting': 'الرسم بالألماس',
  'Fuse beads': 'الخرز الحراري',
  'Knitting colourwork': 'الحياكة الملوّنة',
  'Crochet: corner-to-corner (C2C)': 'كروشيه: من الزاوية إلى الزاوية (C2C)',
  'Crochet: tapestry (single crochet)': 'كروشيه: نسيج ملوّن (غرزة مفردة)',
  'Crochet: filet': 'كروشيه: فيليه',
  Needlepoint: 'التطريز على الكانفا',
  'Latch hook': 'سجاد الخطّاف',
  'Punch needle': 'إبرة التخريم (بانش نيدل)',
  'Friendship bracelet (alpha)': 'أساور الصداقة (ألفا)',
  'Plastic canvas': 'الكانفا البلاستيكية',
  'Bead weaving': 'نسج الخرز',
  Mosaic: 'الفسيفساء',
  Mosaics: 'الفسيفساء',
  'Pixel quilt': 'لحاف البكسل',
};
