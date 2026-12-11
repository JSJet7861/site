import {configured,databaseConfigured,json} from '../server/services.mjs';
export default function handler(req,res) {return json(res,200,{enabled:databaseConfigured(),reportsEnabled:configured()});}
