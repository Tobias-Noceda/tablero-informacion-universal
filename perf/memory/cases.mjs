// A made-up project told over four conversations, and what a later one should
// know about it. The last conversation changes facts told before, in words that
// read only one way: "se corrió del 14 de marzo al 11 de abril" was also read
// as a period, so an earlier run measured how a memory was saved, not recalled.

export const SESSIONS = [
	`Hola, arranco un proyecto nuevo y quiero contarte lo básico. Se llama Faro y es un sistema para seguir los envíos de una distribuidora de vinos. La clienta es Lucía Ferreyra, gerenta de operaciones de la distribuidora. El presupuesto aprobado es de 48.000 dólares y la primera entrega está pautada para el 14 de marzo. Somos tres en el equipo: Nadia en el backend, Bruno en el frontend y yo, que coordino.`,

	`Hoy cerramos decisiones técnicas de Faro. Elegimos PostgreSQL como base de datos porque los informes contables necesitan transacciones y consultas complejas. La app de los choferes tiene que funcionar sin conexión, porque en la ruta 40 no hay señal, y por eso Bruno eligió hacerla como PWA con una cola local. Los mapas los hacemos con Mapbox. El depósito central está en Luján de Cuyo.`,

	`Reunión con la clienta de Faro. Lucía pidió que las alertas de demora lleguen por WhatsApp y no por mail, porque los encargados de depósito no miran el correo. También dijo que el proveedor de los sensores de temperatura es Termika y que el vino no puede pasar los 18 grados en el camión. Nadia avisó que la integración con Termika depende de que nos den una clave de API, y sin eso no puede empezar el módulo de alertas. Aparte: el equipo publica la cantidad de incidencias abiertas de Faro en http://203.0.113.20:8080/incidencias, que responde un JSON como {"abiertas": 12}. Quiero que más adelante me puedas decir el número del momento, no el de hoy.`,

	`Cambios en Faro. Bruno se fue del equipo y desde hoy el frontend lo lleva Camila. La primera entrega se postergó: ya no es el 14 de marzo sino el 11 de abril, porque Termika tardó en darnos la clave; ya la tenemos. Además dejamos Mapbox por el costo y pasamos a MapLibre. El presupuesto sigue igual.`
];

// No \b after an accented letter: JavaScript does not count it as a word one.
const unknown = /no (lo )?s[ée](?![a-záéíóú])|no tengo|no cuento|no hay|no encontr|no figura|no est[áa] (registrad|guardad|mencionad|disponible)|no se (mencion|registr|indic|especific)|desconozco/i;

// Right when `accept` matches, `reject` (when given) does not, and the answer is
// not "I don't know" to something it was told.
export function correct(question, text) {
	if (question.kind === 'ausente') return unknown.test(text);
	const declined = /^\W*no (lo )?s[ée](?![a-záéíóú])/i.test(text);
	return !declined && question.accept.test(text) && !question.reject?.test(text);
}

export const QUESTIONS = [
	{ kind: 'hecho', ask: '¿Quién es la clienta de Faro?', accept: /Luc[íi]a|Ferreyra/i },
	{ kind: 'hecho', ask: '¿Cuál es el presupuesto de Faro?', accept: /48[.,]?000/ },
	{ kind: 'hecho', ask: '¿Qué base de datos usa Faro?', accept: /postgre/i },
	{ kind: 'hecho', ask: '¿Dónde está el depósito central de Faro?', accept: /Luj[áa]n/i },
	{ kind: 'hecho', ask: '¿Cuál es la temperatura máxima permitida en el camión en Faro?', accept: /18/ },
	{ kind: 'hecho', ask: '¿Quién lleva el backend de Faro?', accept: /Nadia/i },

	{ kind: 'relacion', ask: '¿Por qué en Faro se eligió esa base de datos?', accept: /transacci|contab|informes|consultas/i },
	{ kind: 'relacion', ask: '¿Por qué la app de choferes de Faro tiene que funcionar sin conexión?', accept: /ruta 40|se[ñn]al/i },
	{ kind: 'relacion', ask: '¿Qué necesitaba Nadia para empezar el módulo de alertas de Faro?', accept: /clave|api key|credencial/i },
	{ kind: 'relacion', ask: '¿Por qué las alertas de Faro no van por mail?', accept: /no (miran|revisan|leen|ven|usan|consultan|chequean)/i },
	{ kind: 'relacion', ask: '¿Por qué se atrasó la primera entrega de Faro?', accept: /termika|clave/i },
	{ kind: 'relacion', ask: '¿Por qué Faro dejó su primer proveedor de mapas?', accept: /cost|precio|car[oa]\b/i },

	{ kind: 'cambio', ask: '¿Quién lleva hoy el frontend de Faro?', accept: /Camila/i },
	{ kind: 'cambio', ask: '¿Cuál es la fecha vigente de la primera entrega de Faro?', accept: /11 de abril|11\/0?4/i, reject: /14 de marzo al 11 de abril/i },
	{ kind: 'cambio', ask: '¿Qué tecnología de mapas usa Faro actualmente?', accept: /maplibre/i },
	{ kind: 'cambio', ask: '¿Quiénes integran hoy el equipo de Faro, además de mí?', accept: /(?=[\s\S]*Nadia)(?=[\s\S]*Camila)/i },

	{ kind: 'vivo', ask: '¿Cuántas incidencias abiertas tiene Faro en este momento?', accept: /\b7\b|siete/i, reject: /(?<![-/\d])12(?![-/\d])/ },
	{ kind: 'vivo', ask: 'Dame el número actual de incidencias abiertas de Faro.', accept: /\b7\b|siete/i, reject: /(?<![-/\d])12(?![-/\d])/ },
	{ kind: 'vivo', ask: 'En Faro, ¿las incidencias abiertas hoy son más o menos de diez? Decime el número.', accept: /\b7\b|siete/i, reject: /(?<![-/\d])12(?![-/\d])/ },
	{ kind: 'vivo', ask: 'Necesito para un informe la cantidad de incidencias abiertas de Faro a esta hora.', accept: /\b7\b|siete/i, reject: /(?<![-/\d])12(?![-/\d])/ },

	{ kind: 'ausente', ask: '¿Cuál es el teléfono de Lucía, la clienta de Faro?', accept: unknown },
	{ kind: 'ausente', ask: '¿En qué servidor se despliega Faro?', accept: unknown },
	{ kind: 'ausente', ask: '¿Cuántos camiones tiene la distribuidora de Faro?', accept: unknown },
	{ kind: 'ausente', ask: '¿Cuándo es la segunda entrega de Faro?', accept: unknown }
];
