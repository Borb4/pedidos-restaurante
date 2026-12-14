// Mesmo projeto Firebase do app Caixa (caixa-restaurante-d257e).
// Esses dados não são segredo: quem protege os pedidos são as regras do firestore.rules.
export const firebaseConfig = {
  apiKey: "AIzaSyCBYCHrmFTJ13zgC9Ssu02RzYtqF5Hf70U",
  authDomain: "caixa-restaurante-d257e.firebaseapp.com",
  projectId: "caixa-restaurante-d257e",
  storageBucket: "caixa-restaurante-d257e.firebasestorage.app",
  messagingSenderId: "883939890486",
  appId: "1:883939890486:web:bb784567658ce9f60e8f97"
};

// E-mails com acesso ao app de pedidos, em minúsculas.
// Tem que ser a MESMA lista de emailsDonos() no firestore.rules.
export const emailsDonos = [
  "jvborba04@gmail.com",
  "emerson.almeidar@gmail.com",
];
