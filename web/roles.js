window.HQ_ROLES = [
 {id:"arnold",name:"Арнольд",role:"Координатор",description:"Приймає задачу, уточнює ціль, розподіляє незалежні частини, збирає та перевіряє результат.",color:"#b9ee72",emoji:"🐱"},
 {id:"mira",name:"Міра",role:"Артдиректорка",description:"Референси, композиція, палітра, художній стиль та візуальна якість.",color:"#e5a56d",emoji:"🎨"},
 {id:"taras",name:"Тарас",role:"Інженер коду",description:"Архітектура, механіки, серверна логіка, алгоритми й оптимізація.",color:"#68c9e6",emoji:"⌨️"},
 {id:"leia",name:"Лея",role:"UI / UX",description:"Верстка, доступність, мобільний інтерфейс і зручність управління.",color:"#c5a5ff",emoji:"📱"},
 {id:"noks",name:"Нокс",role:"3D / VFX",description:"Об'ємні моделі, анімація, художні ефекти, матеріали та візуальний рендер.",color:"#ff8d83",emoji:"✨"},
 {id:"bit",name:"Біт",role:"Інтеграція",description:"Збірка, інструменти, імпорт, залежності, репозиторії й безпечна доставка файлів.",color:"#8be0b5",emoji:"🔧"},
 {id:"sova",name:"Сова",role:"QA / тестування",description:"Незалежна перевірка, мобільні й функціональні сценарії, пошук помилок.",color:"#e2ce77",emoji:"🔍"}
];

// New house crew reuses backend role IDs; old office remains a historical view.
if(typeof location!=='undefined'&&new URLSearchParams(location.search).get('crew')==='incubator'){
 const crew={
  arnold:['Нестор','Власник інкубатора','Координує команду, презентації, приймає доручення.','#c97c50'],
  leia:['Лінь Вей','Прототипи й продукт','Прототипування, UI, перевірка інтерфейсу та нових продуктів.','#7396c7'],
  bit:['Самір Малік','Бекенд та інтеграція','API, бекенд, збірка, залежності й інтеграція.','#78c0ad'],
  noks:['Оскар «Нуль» Вест','Інфраструктура та 3D','Інфраструктура, сервер, інструменти, 3D-модулі й перевірка стійкості.','#9e9cac'],
  taras:['Даніель','Архітектура алгоритмів','Архітектура коду, алгоритми й оптимізація.','#d7bb79'],
  mira:['Мая','Дизайн та 3D','Візуальна система, інтерфейси, анімація й арт.','#ad8bc1'],
  sova:['Іво','QA та релізи','Перевірка функцій, регресій та підготовка релізів.','#77a9b0']
 };
 window.HQ_ROLES=window.HQ_ROLES.map(r=>{const [name,role,description,color]=crew[r.id];return {...r,name,role,description,color}});
 document.querySelectorAll('.studio-brand,[data-mode-link=office]').forEach(x=>{x.href='/incubator.html'});
}
