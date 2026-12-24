const rows = {
  unserviceable: "The carrier reports no service for PIN {pin}. Your address details are saved. Check the PIN or ask for a human review.|पिन {pin} पर डिलीवरी उपलब्ध नहीं है। पता सहेजा है। पिन जाँचें या किसी कर्मचारी से मदद लें।|PIN {pin} par delivery available nahi hai. Address save hai. PIN check karein ya agent se help lein.|{pin} பின்கோடுக்கு சேவை இல்லை. முகவரி சேமிக்கப்பட்டது. பின்கோடைச் சரிபார்க்கவும் அல்லது உதவி கேட்கவும்.",
  onlyLandmark:
    "Thanks, I have your house number, street and PIN. What’s a nearby landmark, such as a school or shop?|घर नंबर, सड़क और पिन मिल गए हैं। पास का कोई लैंडमार्क बताएं, जैसे स्कूल या दुकान।|House number, street aur PIN mil gaye. Bas paas ka landmark bata dein, jaise school ya shop.|வீட்டு எண், தெரு, பின்கோடு கிடைத்தன. அருகிலுள்ள பள்ளி அல்லது கடை போன்ற அடையாளத்தை மட்டும் சொல்லுங்கள்.",
  remaining:
    "Thanks. I still need the following details only. Please send your|धन्यवाद। अब केवल ये जानकारी भेजें|Thanks, ab sirf ye bhejein|நன்றி. மீதமுள்ள இந்த விவரங்களை மட்டும் அனுப்பவும்",
  house: "house number|घर नंबर|house number|வீட்டு எண்",
  street: "street or locality|सड़क या इलाका|street ya area|தெரு அல்லது பகுதி",
  landmark:
    "nearby landmark|पास का लैंडमार्क|paas ka landmark|அருகிலுள்ள அடையாளம்",
  postal: "six-digit PIN|छह अंकों का पिन|6 digit PIN|ஆறு இலக்க பின்கோடு",
  expired:
    "That slot has already passed.|वह समय बीत चुका है।|Woh time nikal gaya hai.|அந்த நேரம் கடந்துவிட்டது.",
  unavailable:
    "That date is unavailable. We deliver today through the next three days, except Sundays.|यह तारीख उपलब्ध नहीं है। रविवार को डिलीवरी नहीं होती।|Woh date available nahi hai. Sunday ko delivery nahi hoti.|அந்த தேதி கிடைக்கவில்லை. ஞாயிறு டெலிவரி இல்லை.",
  chooseDay:
    "Which day works for you?|कौन सा दिन ठीक रहेगा?|Kaunsa din theek rahega?|எந்த நாள் உங்களுக்கு வசதி?",
  chooseTime:
    "Would you prefer morning, afternoon or evening?|सुबह, दोपहर या शाम?|Subah, dopahar ya shaam?|காலை, மதியம் அல்லது மாலை?",
  paymentPending:
    "Payment link requested. Payment is still pending.|भुगतान लिंक का अनुरोध किया गया है। भुगतान अभी बाकी है।|Payment link request ho gayi. Payment abhi pending hai.|கட்டண இணைப்பு கோரப்பட்டது. கட்டணம் இன்னும் நிலுவையில் உள்ளது.",
  hello: "Hi!|नमस्ते!|Namaste!|வணக்கம்!",
  formal: "Greetings.|नमस्कार।|Namaskar.|வணக்கம்.",
  CUSTOMER_NOT_REACHABLE:
    "We couldn't reach you.|आपसे संपर्क नहीं हुआ।|Aapse contact nahi hua.|உங்களைத் தொடர்புகொள்ள முடியவில்லை.",
  FUTURE_DELIVERY_REQUESTED:
    "You asked for delivery later.|आपने बाद में डिलीवरी मांगी थी।|Aapne baad mein delivery maangi thi.|பின்னர் டெலிவரி கேட்டீர்கள்.",
  ADDRESS_ISSUE:
    "We couldn't find your address.|पता नहीं मिला।|Pata nahi mila.|முகவரி கிடைக்கவில்லை.",
  CUSTOMER_REFUSED:
    "Delivery was declined. Do you still want this order?|डिलीवरी मना हुई थी। क्या अब भी ऑर्डर चाहिए?|Delivery mana hui thi. Order ab bhi chahiye?|டெலிவரி மறுக்கப்பட்டது. ஆர்டர் இன்னும் வேண்டுமா?",
  COD_NOT_READY:
    "Cash wasn't available. Pay online or choose another slot?|नकद नहीं था। ऑनलाइन भुगतान या नया समय?|Cash nahi tha. Online pay karna hai ya naya time?|பணம் இல்லை. ஆன்லைனில் செலுத்தவா அல்லது வேறு நேரமா?",
  when: "Which day and time? Today to 3 days ahead, except Sunday. Morning, afternoon or evening.|कौन सा दिन और समय? आज से तीन दिन तक, रविवार छोड़कर। सुबह, दोपहर या शाम।|Kaunsa din aur time? Aaj se 3 din tak, Sunday chhodkar. Subah, dopahar ya shaam.|எந்த நாள், நேரம்? இன்று முதல் மூன்று நாட்களுக்குள், ஞாயிறு தவிர. காலை, மதியம் அல்லது மாலை.",
  where:
    "Send house number and street, landmark and six-digit PIN.|घर नंबर, सड़क, लैंडमार्क और छह अंकों का पिन भेजें।|House number, street, landmark aur 6 digit PIN bhejein.|வீட்டு எண், தெரு, அடையாளம் மற்றும் ஆறு இலக்க பின்கோடு அனுப்பவும்.",
  pin: "Please check the PIN and send a serviceable six-digit code.|कृपया सही छह अंकों का सेवा योग्य पिन भेजें।|Valid 6 digit serviceable PIN bhejein.|சேவை உள்ள சரியான ஆறு இலக்க பின்கோடு அனுப்பவும்.",
  confirm:
    "Is this correct? Reply yes or no.|क्या यह सही है? हाँ या नहीं लिखें।|Sahi hai? Haan ya nahi likhein.|சரியா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.",
  rto: "Return to sender|ऑर्डर वापस भेजें|Order wapas bhejein|அனுப்பியவருக்குத் திருப்பி அனுப்பவும்",
  prepaid:
    "Switch to prepaid and request a payment link|ऑनलाइन भुगतान लिंक मंगाएँ|Prepaid par switch karke payment link mangayein|ஆன்லைன் கட்டண இணைப்பைக் கோரவும்",
  done: "Confirmed. Thank you!|पुष्टि हो गई। धन्यवाद!|Confirm ho gaya. Dhanyavaad!|உறுதி செய்யப்பட்டது. நன்றி!",
  close_politely:
    "Sorry for the trouble. I'll close this chat. You can contact the delivery desk for help.|असुविधा के लिए खेद है। बातचीत यहीं समाप्त करते हैं। मदद के लिए डिलीवरी टीम से संपर्क करें।|Pareshani ke liye maaf kijiye. Chat band kar rahe hain. Help ke liye delivery team se baat karein.|சிரமத்திற்கு மன்னிக்கவும். உரையாடலை முடிக்கிறேன். உதவிக்கு டெலிவரி குழுவை அணுகவும்.",
  no_promise:
    "I can't offer discounts, refunds or free delivery.|मैं छूट, रिफंड या मुफ्त डिलीवरी नहीं दे सकता।|Discount, refund ya free delivery nahi de sakte.|தள்ளுபடி, பணத்திருப்பு அல்லது இலவச டெலிவரி வழங்க முடியாது.",
  redirect:
    "I can help with delivery time, address, payment or return.|मैं डिलीवरी समय, पता, भुगतान या वापसी में मदद कर सकता हूँ।|Delivery time, address, payment ya return mein madad kar sakte hain.|டெலிவரி நேரம், முகவரி, கட்டணம் அல்லது திருப்பி அனுப்ப உதவ முடியும்.",
  reminder:
    "One reminder about your delivery.|डिलीवरी के लिए एक रिमाइंडर।|Delivery ke liye ek reminder.|டெலிவரி குறித்த நினைவூட்டல்.",
  ops: "Our team will review this.|हमारी टीम इसकी जाँच करेगी।|Team ise check karegi.|எங்கள் குழு இதைச் சரிபார்க்கும்.",
  morning: "morning|सुबह|subah|காலை",
  afternoon: "afternoon|दोपहर|dopahar|மதியம்",
  evening: "evening|शाम|shaam|மாலை",
};
export const say = (c, k) =>
  rows[k]?.split("|")[["en", "hi", "hinglish", "ta"].indexOf(c.lang)] ||
  rows[k]?.split("|")[0] ||
  "";
